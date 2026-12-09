import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requirePupilAccess, withAuthz } from "@/lib/authz";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "record");
    const obs = await prisma.observation.create({
      data: {
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        authorId: user.id,
        authorRole: user.role,
        body: String(body.body || ""),
        audience: body.audience || "SENCO_ONLY",
        approvalStatus: "SUBMITTED",
        sensitiveReviewNeeded: Boolean(body.sensitive),
      },
    });
    return NextResponse.json({ observation: obs });
  });
}
