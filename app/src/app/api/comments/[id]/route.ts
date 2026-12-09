import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireFamilyWrite, requirePupilAccess, withAuthz } from "@/lib/authz";
import { isParentPool } from "@/lib/rbac";
import { cleanText } from "@/lib/input";
import { notifyApprovers } from "@/lib/notify";
import { writeAudit } from "@/lib/audit";

/** D4: the author rewords their own comment. Earlier wordings are kept; a family comment is reviewed again. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  return withAuthz(async () => {
    const comment = await prisma.comment.findUnique({ where: { id: String(id) } });
    if (!comment || !comment.pupilId) throw new AuthzError("NOT_FOUND", 404);
    const pupil = await requirePupilAccess(user, comment.pupilId, "read");
    if (comment.authorId !== user.id) throw new AuthzError("NOT_YOUR_COMMENT", 403);
    if (comment.withdrawnAt) throw new AuthzError("WITHDRAWN", 409);
    await requireFamilyWrite(user, pupil.id);
    const b = await req.json().catch(() => ({}));
    const text = cleanText(b.body);
    if (!text) throw new AuthzError("BODY_REQUIRED", 400);
    if (text === comment.body) return NextResponse.json({ comment });
    const family = isParentPool(user.role);
    const previous = Array.isArray(comment.previousJson) ? comment.previousJson : [];
    const updated = await prisma.comment.update({
      where: { id: comment.id },
      data: {
        body: text,
        previousJson: [...previous, { body: comment.body, editedAt: (comment.editedAt ?? comment.createdAt).toISOString() }],
        editedAt: new Date(),
        approvalStatus: family ? "SUBMITTED" : comment.approvalStatus,
      },
    });
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "COMMENT_EDITED", entityType: "Comment", entityId: comment.id, before: { body: comment.body }, after: { body: text } });
    if (family) await notifyApprovers(pupil.tenantId, pupil.id);
    return NextResponse.json({ comment: updated });
  });
}
