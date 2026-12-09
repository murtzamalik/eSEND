import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { parentCanSeeApproval } from "@/lib/permissions";
import { authzErrorResponse, requirePupilAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { markGapsVisible } from "@/lib/sessions-engine";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await ctx.params;
  try {
    await requirePupilAccess(user, id, "read");
  } catch (e) {
    return authzErrorResponse(e);
  }

  const gaps = await markGapsVisible(id);
  const awaiting = await prisma.deliveryRecord.count({
    where: { pupilId: id, approvalStatus: "SUBMITTED" },
  });
  const delivered = await prisma.deliveryRecord.count({
    where: { pupilId: id, status: "DELIVERED" },
  });
  const actions = await prisma.actionItem.count({
    where: { pupilId: id, status: "OPEN" },
  });
  let deliveries = await prisma.deliveryRecord.findMany({
    where: { pupilId: id },
    orderBy: { occurredAt: "desc" },
    take: 20,
  });
  if (user.role === "PARENT" || user.role === "PUPIL") {
    deliveries = deliveries.filter((d) => parentCanSeeApproval(d.approvalStatus));
  }
  if (user.role === "SCHOOL_ADMIN") {
    deliveries = deliveries.map((d) => ({ ...d, note: null }));
  }

  const plan = await prisma.ehcpVersion.findFirst({
    where: { pupilId: id, status: "CURRENT" },
  });

  return NextResponse.json({
    planStatus: plan?.status || null,
    planVersion: plan?.versionNumber || null,
    gaps: gaps.map((g) => ({
      id: g.id,
      provision: g.provisionItem.itemRef,
      startsAt: g.startsAt,
      status: g.status,
    })),
    kpis: {
      delivered,
      noRecord: gaps.length,
      awaitingApproval: awaiting,
      openActions: actions,
    },
    deliveries,
    deliveryVsProgress:
      "Dashboard separates provision delivered from pupil progress (G3). Progress ratings require evidence.",
  });
}
