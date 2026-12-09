import { prisma } from "./db";
import { reasonResponsibility } from "./delivery-reasons";

const PUBLISHED = ["APPROVED", "AUTO_PUBLISHED"];

/**
 * G3: delivery (what the school and services provided) kept apart from progress (how the pupil is doing
 * against outcomes). Families only see published records.
 */
export async function pupilSummary(pupilId: string, planVersionId: string | null, publishedOnly: boolean) {
  const records = await prisma.deliveryRecord.findMany({
    where: { pupilId, ...(planVersionId ? { planVersionId } : {}), ...(publishedOnly ? { approvalStatus: { in: PUBLISHED as never } } : {}) },
    select: { status: true, reason: true },
  });
  const notDelivered = { SCHOOL: 0, EXTERNAL: 0, PUPIL: 0, CLOSURE: 0 };
  let delivered = 0;
  for (const r of records) {
    if (r.status === "DELIVERED") delivered++;
    else if (r.status !== "ALTERED") notDelivered[reasonResponsibility(r.reason) ?? "SCHOOL"]++;
  }
  const noRecord = await prisma.expectedSession.count({ where: { pupilId, status: "NO_RECORD", endsAt: { lt: new Date() } } });
  const outcomes = planVersionId ? await prisma.outcome.findMany({ where: { planVersionId } }) : [];
  const ratings = outcomes.length
    ? await prisma.outcomeRating.findMany({ where: { outcomeId: { in: outcomes.map((o) => o.id) }, status: "APPROVED" } })
    : [];
  const progress = outcomes.map((o) => {
    const mine = ratings.filter((r) => r.outcomeId === o.id).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return { ref: o.itemRef, latest: mine[0]?.rating ?? null, ratedAt: mine[0]?.createdAt ?? null, ratings: mine.length };
  });
  return { delivery: { delivered, notDelivered, noRecord: publishedOnly ? null : noRecord }, progress };
}
