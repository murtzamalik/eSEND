import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireFamilyWrite, requirePupilAccess, withAuthz } from "@/lib/authz";
import { chooseSensitivity, classAccess, defaultSensitivity } from "@/lib/sensitivity";
import { viewerFor } from "@/lib/sensitivity-server";
import { isParentPool } from "@/lib/rbac";
import { cleanText } from "@/lib/input";
import { MEDIA_CONSENT, UploadError, currentConsent, saveAttachment } from "@/lib/attachments";
import { notifyApprovers } from "@/lib/notify";
import { writeAudit } from "@/lib/audit";

/** List a pupil's files: ?pupilId=&kind=MEDIA|REVIEW_CONTRIBUTION */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const url = new URL(req.url);
    const pupil = await requirePupilAccess(user, url.searchParams.get("pupilId") ?? "", "read");
    const kind = url.searchParams.get("kind") === "REVIEW_CONTRIBUTION" ? "REVIEW_CONTRIBUTION" : "MEDIA";
    const rows = await prisma.attachment.findMany({ where: { pupilId: pupil.id, kind, hiddenAt: null }, orderBy: { createdAt: "desc" } });
    // Families see media and their own review uploads only.
    const family = isParentPool(user.role) && kind === "REVIEW_CONTRIBUTION" ? rows.filter((r) => r.uploadedById === user.id) : rows;
    // Q1: files have no summary, so only people with full access to their class see them.
    const viewer = await viewerFor(user);
    const visible = family.filter((a) => classAccess(viewer, a.sensitivity, { pupilTenantId: pupil.tenantId, authorId: a.uploadedById }) === "full");
    return NextResponse.json({
      attachments: visible.map((a) => ({ id: a.id, filename: a.filename, fileType: a.fileType, sizeBytes: a.sizeBytes, caption: a.caption, ownerId: a.ownerId, createdAt: a.createdAt })),
    });
  });
}

/** Upload (multipart): file, kind, and pupilId for MEDIA or contributionId for REVIEW_CONTRIBUTION; caption optional. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!form || !(file instanceof Blob)) throw new AuthzError("FILE_REQUIRED", 400);
    const kind = form.get("kind");
    const filename = (file as File).name || "upload";
    const bytes = Buffer.from(await file.arrayBuffer());
    const caption = cleanText(form.get("caption"), 300) || null;
    try {
      if (kind === "REVIEW_CONTRIBUTION") {
        // H2: the person asked to contribute adds files to their contribution.
        const c = await prisma.reviewContribution.findUnique({ where: { id: String(form.get("contributionId") || "") } });
        if (!c || c.contributorUserId !== user.id) throw new AuthzError("NOT_FOUND", 404);
        const pack = await prisma.reviewPack.findUniqueOrThrow({ where: { id: c.reviewPackId } });
        if (pack.status === "FROZEN") throw new AuthzError("PACK_FROZEN", 409);
        const pupil = await requirePupilAccess(user, pack.pupilId, "read");
        await requireFamilyWrite(user, pupil.id);
        const a = await saveAttachment({ tenantId: pupil.tenantId, pupilId: pupil.id, kind, ownerId: c.id, filename, bytes, uploadedById: user.id, caption });
        await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "FILE_UPLOADED", entityType: "Attachment", entityId: a.id, after: { kind, fileType: a.fileType } });
        if (isParentPool(user.role)) await notifyApprovers(pupil.tenantId, pupil.id);
        return NextResponse.json({ attachment: { id: a.id } });
      }
      if (kind === "MEDIA") {
        // K7: staff add media only while the family's consent is in place.
        if (isParentPool(user.role)) throw new AuthzError("FORBIDDEN", 403);
        const pupil = await requirePupilAccess(user, String(form.get("pupilId") || ""), "record");
        const consent = await currentConsent(pupil.id, MEDIA_CONSENT);
        if (!consent?.granted) throw new AuthzError("NO_MEDIA_CONSENT", 403);
        let sensitivity;
        try {
          sensitivity = chooseSensitivity(form.get("sensitivity"), defaultSensitivity(user.role, "media"));
        } catch {
          throw new AuthzError("INVALID_SENSITIVITY", 400);
        }
        const a = await saveAttachment({ tenantId: pupil.tenantId, pupilId: pupil.id, kind, filename, bytes, uploadedById: user.id, caption, consentId: consent.id, sensitivity });
        await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "FILE_UPLOADED", entityType: "Attachment", entityId: a.id, after: { kind, fileType: a.fileType } });
        return NextResponse.json({ attachment: { id: a.id } });
      }
      throw new AuthzError("INVALID_KIND", 400);
    } catch (e) {
      if (e instanceof UploadError) throw new AuthzError(e.code, e.status);
      throw e;
    }
  });
}
