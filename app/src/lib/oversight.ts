import { subDays } from "date-fns";
import { prisma } from "./db";

export const GAP_ESCALATION_DAYS = 14;
export const ACTION_ESCALATION_DAYS = 7;

/**
 * What senior leaders should step in on at one school (F3): actions that someone escalated or that are a
 * week past due, sessions left unrecorded for two weeks, and concerns escalated or past their response date.
 */
export async function schoolOversight(tenantId: string, now = new Date(), excludePupilIds: string[] = []) {
  const skip = new Set(excludePupilIds);
  const [actions, gaps, concerns, pupils] = await Promise.all([
    prisma.actionItem.findMany({ where: { tenantId, status: "OPEN" } }),
    prisma.expectedSession.findMany({
      where: { tenantId, status: "NO_RECORD", endsAt: { lt: subDays(now, GAP_ESCALATION_DAYS) } },
      select: { pupilId: true, startsAt: true },
    }),
    prisma.concern.findMany({ where: { tenantId, status: { not: "RESOLVED" } } }),
    prisma.pupil.findMany({ where: { tenantId }, select: { id: true, legalName: true, preferredName: true } }),
  ]);
  const name = new Map(pupils.map((p) => [p.id, p.preferredName || p.legalName]));

  const escalatedActions = actions
    .filter((a) => !skip.has(a.pupilId))
    .filter((a) => a.escalated || a.dueDate < subDays(now, ACTION_ESCALATION_DAYS))
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
    .map((a) => ({ ...a, pupilName: name.get(a.pupilId) ?? "Unknown", daysOverdue: Math.max(0, Math.floor((now.getTime() - a.dueDate.getTime()) / 86_400_000)) }));

  const gapsByPupil = new Map<string, { count: number; oldest: Date }>();
  for (const g of gaps) {
    if (skip.has(g.pupilId)) continue;
    const e = gapsByPupil.get(g.pupilId);
    if (!e) gapsByPupil.set(g.pupilId, { count: 1, oldest: g.startsAt });
    else {
      e.count++;
      if (g.startsAt < e.oldest) e.oldest = g.startsAt;
    }
  }
  const persistentGaps = [...gapsByPupil.entries()]
    .map(([pupilId, v]) => ({ pupilId, pupilName: name.get(pupilId) ?? "Unknown", ...v }))
    .sort((a, b) => b.count - a.count);

  // Safeguarding referrals stay with the safeguarding process and are not listed here.
  const overdueConcerns = concerns
    .filter((c) => !skip.has(c.pupilId) && c.type !== "SAFEGUARDING_ROUTE")
    .filter((c) => c.escalated || (c.respondDueAt && c.respondDueAt < now))
    .map((c) => ({ id: c.id, pupilId: c.pupilId, pupilName: name.get(c.pupilId) ?? "Unknown", type: c.type, status: c.status, respondDueAt: c.respondDueAt, escalated: c.escalated }));

  return { escalatedActions, persistentGaps, overdueConcerns };
}
