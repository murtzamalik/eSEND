import { subDays } from "date-fns";
import { prisma } from "./db";

/** Alert kinds a person can switch on or off (L2). */
export const ALERT_KINDS = {
  approval: "Records waiting for my approval",
  overdue: "Sessions I have not recorded",
  review: "Annual review requests",
  planVersion: "New or amended plans",
  concern: "Concerns raised",
} as const;
/** Besides the kinds above, `email: false` in a person's preferences stops alert emails but keeps in-app alerts. */
export type AlertKind = keyof typeof ALERT_KINDS;
export const DEFAULT_PREFERENCES: Record<AlertKind, boolean> = { approval: true, overdue: true, review: true, planVersion: true, concern: true };

/**
 * Create in-app alerts (L1). An alert holds a neutral title and a link only, so nothing about a pupil
 * leaves the app if alerts are later also sent by email or text. People who switched a kind off get nothing.
 */
export async function notify(userIds: (string | null | undefined)[], kind: AlertKind, title: string, link: string) {
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return 0;
  const prefs = await prisma.notificationPreference.findMany({ where: { userId: { in: ids } } });
  const off = new Set(prefs.filter((p) => (p.json as Record<string, unknown> | null)?.[kind] === false).map((p) => p.userId));
  const targets = ids.filter((id) => !off.has(id));
  for (const userId of targets) await prisma.notification.create({ data: { userId, kind, title, link } });
  // The email says only that there is something new, with the link (L1).
  const { queueEmailForUsers } = await import("./mail");
  await queueEmailForUsers(targets, kind === "review" ? "reviewRequest" : "alert", link);
  return targets.length;
}

/** SENCo and headteacher at the school, who approve records. */
export async function approversOf(tenantId: string) {
  const users = await prisma.user.findMany({
    where: { organisationId: tenantId, role: { in: ["SENCO", "HEADTEACHER"] }, accessRevokedAt: null },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function notifyApprovers(tenantId: string, pupilId: string) {
  return notify(await approversOf(tenantId), "approval", "A record is waiting for your approval", `/app/approvals?pupil=${pupilId}`);
}

/** Families and assigned staff hear that the plan in force has changed. */
export async function notifyPlanChange(pupilId: string) {
  const [parents, staff] = await Promise.all([
    prisma.parentPupilLink.findMany({ where: { pupilId }, select: { parentUserId: true } }),
    prisma.pupilAssignment.findMany({ where: { pupilId, active: true }, select: { userId: true } }),
  ]);
  return notify([...parents.map((p) => p.parentUserId), ...staff.map((s) => s.userId)], "planVersion", "A plan has a new version", `/app/pupils/${pupilId}`);
}

/** Nightly: tell each person about yesterday's sessions of theirs that still have no record. */
export async function notifyOverdue(now = new Date()) {
  const since = subDays(now, 1);
  const gaps = await prisma.expectedSession.findMany({
    where: { status: "NO_RECORD", endsAt: { gte: since, lt: now } },
    include: { provisionItem: { select: { assigneeUserId: true } } },
  });
  const people = gaps.map((g) => (g as { provisionItem?: { assigneeUserId: string | null } | null }).provisionItem?.assigneeUserId);
  return notify(people, "overdue", "You have sessions with no record", "/app/my-day");
}
