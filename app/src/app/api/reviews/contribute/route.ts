import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireFamilyWrite, requirePupilAccess, withAuthz } from "@/lib/authz";
import { cleanText } from "@/lib/input";
import { writeAudit } from "@/lib/audit";

/** A parent or professional sends the contribution they were asked for (H2, I2). Body: { contributionId, body }. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const c = await prisma.reviewContribution.findUnique({ where: { id: String(b.contributionId || "") } });
    if (!c || c.contributorUserId !== user.id) throw new AuthzError("NOT_FOUND", 404);
    const pack = await prisma.reviewPack.findUniqueOrThrow({ where: { id: c.reviewPackId } });
    // Same pupil check as file uploads: a blocked or removed contributor cannot send.
    await requirePupilAccess(user, pack.pupilId, "read");
    await requireFamilyWrite(user, pack.pupilId);
    if (pack.status === "FROZEN") throw new AuthzError("PACK_FROZEN", 409);
    const text = cleanText(b.body, 20_000);
    if (!text) throw new AuthzError("BODY_REQUIRED", 400);
    await prisma.reviewContribution.update({ where: { id: c.id }, data: { body: text, status: "RECEIVED", receivedAt: new Date(), submittedById: user.id } });
    await writeAudit({ tenantId: pack.tenantId, actorId: user.id, actorRole: user.role, action: "REVIEW_CONTRIBUTION_SENT", entityType: "ReviewContribution", entityId: c.id });
    return NextResponse.json({ ok: true });
  });
}
