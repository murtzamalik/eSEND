import { addWeeks, startOfDay } from "date-fns";
import { prisma } from "./db";
import { regenerateExpectedSessions } from "./sessions-engine";

/** How far ahead expected sessions are kept (C3). The nightly job tops this up. */
export const HORIZON_WEEKS = 6;

/**
 * Remove expected sessions from `from` onwards that nobody has logged, for provision that has
 * changed or ended. Logged sessions and everything in the past are left exactly as they were.
 */
export async function retireFutureSessions(provisionItemIds: string[], from: Date) {
  if (!provisionItemIds.length) return 0;
  const future = await prisma.expectedSession.findMany({
    where: { provisionItemId: { in: provisionItemIds }, startsAt: { gte: from }, status: "NO_RECORD" },
    select: { id: true },
  });
  if (!future.length) return 0;
  const logged = new Set(
    (
      await prisma.deliveryRecord.findMany({
        where: { expectedSessionId: { in: future.map((s) => s.id) } },
        select: { expectedSessionId: true },
      })
    ).map((d) => d.expectedSessionId)
  );
  const ids = future.map((s) => s.id).filter((id) => !logged.has(id));
  if (!ids.length) return 0;
  const { count } = await prisma.expectedSession.deleteMany({ where: { id: { in: ids } } });
  return count;
}

/** Create expected sessions for every timetabled item in a pupil's current plan. */
export async function regenerateForPupil(pupilId: string, now = new Date()) {
  const current = await prisma.ehcpVersion.findFirst({ where: { pupilId, status: "CURRENT" } });
  if (!current) return 0;
  const items = await prisma.provisionItem.findMany({ where: { pupilId, planVersionId: current.id } });
  let created = 0;
  for (const p of items) {
    if (!p.scheduleJson || p.recordingFrequency === "as_needed") continue;
    created += (await regenerateExpectedSessions({ provisionItemId: p.id, from: startOfDay(now), to: addWeeks(now, HORIZON_WEEKS) })).created;
  }
  return created;
}

/** Nightly top-up for every pupil with a current plan (C3). Safe to run repeatedly. */
export async function regenerateAll(now = new Date()) {
  const plans = await prisma.ehcpVersion.findMany({ where: { status: "CURRENT" }, select: { pupilId: true } });
  let created = 0;
  for (const p of plans) created += await regenerateForPupil(p.pupilId, now);
  return { pupils: plans.length, created };
}

const norm = (s?: string | null) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * When a new plan version becomes current, keep the school's set-up for items whose wording and
 * frequency did not change (same reference), so only changed items need attention (J3).
 */
export async function carryOverSetup(previousVersionId: string, newVersionId: string) {
  const [before, after] = await Promise.all([
    prisma.provisionItem.findMany({ where: { planVersionId: previousVersionId } }),
    prisma.provisionItem.findMany({ where: { planVersionId: newVersionId } }),
  ]);
  const byRef = new Map(before.map((p) => [p.itemRef, p]));
  let kept = 0;
  for (const p of after) {
    const old = byRef.get(p.itemRef);
    if (!old || p.assigneeUserId || p.scheduleJson) continue;
    if (norm(old.wordingAsIssued) !== norm(p.wordingAsIssued) || norm(old.frequencyText) !== norm(p.frequencyText)) continue;
    await prisma.provisionItem.update({
      where: { id: p.id },
      data: {
        assigneeUserId: old.assigneeUserId,
        oversightUserId: old.oversightUserId,
        scheduleJson: old.scheduleJson == null ? undefined : (old.scheduleJson as object),
        recordingFrequency: old.recordingFrequency,
        scheduleEffective: new Date(),
      },
    });
    kept++;
  }
  // School-only items are not in the issued plan, so they move across unchanged.
  for (const s of before.filter((p) => p.isSchoolOnly)) {
    await prisma.provisionItem.create({
      data: {
        pupilId: s.pupilId,
        planVersionId: newVersionId,
        tenantId: s.tenantId,
        section: s.section,
        itemRef: s.itemRef,
        wordingAsIssued: s.wordingAsIssued,
        frequencyText: s.frequencyText,
        providedByText: s.providedByText,
        isSchoolOnly: true,
        assigneeUserId: s.assigneeUserId,
        oversightUserId: s.oversightUserId,
        scheduleJson: s.scheduleJson == null ? undefined : (s.scheduleJson as object),
        recordingFrequency: s.recordingFrequency,
        scheduleEffective: new Date(),
      },
    });
  }
  return kept;
}
