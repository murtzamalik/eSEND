import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requirePupilAccess, withAuthz } from "@/lib/authz";
import { isParentPool } from "@/lib/rbac";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "read");
    const family = isParentPool(user.role);
    const comment = await prisma.comment.create({
      data: {
        authorId: user.id,
        authorRole: user.role,
        body: String(body.body || ""),
        // Families always write to the parent audience and need approval.
        audience: family ? "PARENT" : body.audience || "STAFF",
        targetType: String(body.targetType || "Pupil"),
        targetId: String(body.targetId || pupil.id),
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        approvalStatus: family ? "SUBMITTED" : "APPROVED",
      },
    });
    return NextResponse.json({ comment });
  });
}
