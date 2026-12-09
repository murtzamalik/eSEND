import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createReviewPack, freezePack, refreshContributionStatuses } from "@/lib/reviews";
import { prisma } from "@/lib/db";
import { requirePupilAccess, requireReviewPackAccess, withAuthz } from "@/lib/authz";

const REVIEW_ROLES = ["SENCO", "HEADTEACHER", "SCHOOL_ADMIN"];

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!REVIEW_ROLES.includes(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    if (body.freezeId) {
      await requireReviewPackAccess(user, body.freezeId, "home");
      const pack = await freezePack(body.freezeId);
      return NextResponse.json({ pack });
    }
    if (body.refreshId) {
      await requireReviewPackAccess(user, body.refreshId, "home");
      await refreshContributionStatuses(body.refreshId);
      return NextResponse.json({ ok: true });
    }
    const pupil = await requirePupilAccess(user, body.pupilId, "home");
    const pack = await createReviewPack({
      pupilId: pupil.id,
      tenantId: pupil.tenantId,
      meetingDate: new Date(body.meetingDate),
    });
    if (Array.isArray(body.contributors)) {
      for (const c of body.contributors) {
        await prisma.reviewContribution.create({
          data: {
            reviewPackId: pack.id,
            contributor: String(c?.name || ""),
            dueDate: c?.dueDate ? new Date(c.dueDate) : null,
          },
        });
      }
    }
    return NextResponse.json({ pack });
  });
}
