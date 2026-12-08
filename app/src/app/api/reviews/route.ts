import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createReviewPack, freezePack, refreshContributionStatuses } from "@/lib/reviews";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  if (body.freezeId) {
    const pack = await freezePack(body.freezeId);
    return NextResponse.json({ pack });
  }
  if (body.refreshId) {
    await refreshContributionStatuses(body.refreshId);
    return NextResponse.json({ ok: true });
  }
  const pack = await createReviewPack({
    pupilId: body.pupilId,
    tenantId: user.organisationId!,
    meetingDate: new Date(body.meetingDate),
  });
  if (body.contributors?.length) {
    for (const c of body.contributors) {
      await prisma.reviewContribution.create({
        data: {
          reviewPackId: pack.id,
          contributor: c.name,
          dueDate: c.dueDate ? new Date(c.dueDate) : null,
        },
      });
    }
  }
  return NextResponse.json({ pack });
}
