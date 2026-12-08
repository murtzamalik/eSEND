import { addDays, addWeeks } from "date-fns";
import { prisma } from "./db";

/** Statutory defaults — configurable settings in production (LAW-01). */
export function computeStatutoryDates(meetingDate: Date) {
  return {
    circulateBy: addWeeks(meetingDate, -2),
    schoolReportBy: addWeeks(meetingDate, 2),
    laDecisionBy: addWeeks(meetingDate, 4),
  };
}

export function computeAppealDeadline(decisionLetterDate: Date) {
  return addDays(decisionLetterDate, 60); // neutral info; not legal advice
}

export async function createReviewPack(params: {
  pupilId: string;
  tenantId: string;
  meetingDate: Date;
}) {
  const dates = computeStatutoryDates(params.meetingDate);
  const pack = await prisma.reviewPack.create({
    data: {
      pupilId: params.pupilId,
      tenantId: params.tenantId,
      meetingDate: params.meetingDate,
      ...dates,
      status: "DRAFT",
    },
  });
  return pack;
}

export async function freezePack(packId: string) {
  const pack = await prisma.reviewPack.findUniqueOrThrow({
    where: { id: packId },
    include: { contributions: true, pupil: true },
  });
  const provisions = await prisma.provisionItem.findMany({
    where: { pupilId: pack.pupilId },
  });
  const gaps = await prisma.expectedSession.findMany({
    where: { pupilId: pack.pupilId, status: "NO_RECORD" },
  });
  const deliveries = await prisma.deliveryRecord.findMany({
    where: { pupilId: pack.pupilId, approvalStatus: { in: ["APPROVED", "AUTO_PUBLISHED"] } },
  });
  const snapshot = {
    pupil: pack.pupil.legalName,
    meetingDate: pack.meetingDate,
    contributions: pack.contributions,
    provisions: provisions.map((p) => ({ ref: p.itemRef, wording: p.wordingAsIssued })),
    gaps: gaps.length,
    deliveries: deliveries.length,
    frozenAt: new Date().toISOString(),
    label: "Review pack snapshot — school record linked to plan version",
  };
  return prisma.reviewPack.update({
    where: { id: packId },
    data: { status: "FROZEN", frozenAt: new Date(), snapshotJson: snapshot },
  });
}

export async function refreshContributionStatuses(packId: string) {
  const now = new Date();
  const items = await prisma.reviewContribution.findMany({ where: { reviewPackId: packId } });
  for (const c of items) {
    if (c.status === "OUTSTANDING" && c.dueDate && c.dueDate < now) {
      await prisma.reviewContribution.update({
        where: { id: c.id },
        data: { status: "OVERDUE" },
      });
    }
  }
}
