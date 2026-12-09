import type { Role } from "@prisma/client";
import { isParentPool } from "./rbac";

/** Kinds of concern (K1, K5, K6) and the plan-change recommendation (J5). */
export const CONCERN_TYPES = ["CONCERN", "DISPUTE", "DISAGREEMENT", "SAFEGUARDING_ROUTE", "PLAN_CHANGE_RECOMMENDATION"] as const;
export type ConcernType = (typeof CONCERN_TYPES)[number];

export const CONCERN_LABELS: Record<ConcernType, string> = {
  CONCERN: "Concern",
  DISAGREEMENT: "Disagreement about provision",
  DISPUTE: "Dispute the accuracy of a record",
  SAFEGUARDING_ROUTE: "Safeguarding (goes to the school's safeguarding lead)",
  PLAN_CHANGE_RECOMMENDATION: "Recommend a change to the plan (to the LA)",
};

/** Statuses a concern moves through; ESCALATED also places a legal hold. */
export const CONCERN_STATUSES = ["RAISED", "ACKNOWLEDGED", "RESPONDED", "RESOLVED", "ESCALATED"] as const;

const SENIOR: Role[] = ["SENCO", "HEADTEACHER", "DPO"];
const LA: Role[] = ["LA_USER", "LA_ADMIN"];
/** Professionals who may recommend plan changes; they cannot amend the plan themselves. */
const RECOMMENDERS: Role[] = ["SOCIAL_WORKER", "HEALTH_PROFESSIONAL", "EXTERNAL_PROFESSIONAL", "SENCO", "HEADTEACHER"];

export function mayRaise(role: Role, type: ConcernType): boolean {
  if (type === "PLAN_CHANGE_RECOMMENDATION") return RECOMMENDERS.includes(role);
  if (LA.includes(role)) return type !== "SAFEGUARDING_ROUTE";
  return true;
}

/**
 * Who sees a concern on a pupil they can already read: the person who raised it, senior staff at
 * the pupil's school, and the LA for plan-change recommendations only. Families and other staff
 * never see other people's concerns, and nobody but senior staff sees safeguarding referrals.
 */
export function canSeeConcern(
  user: { id: string; role: Role; organisationId: string | null },
  c: { raisedById: string; type: string; tenantId: string }
): boolean {
  if (c.raisedById === user.id) return true;
  if (isParentPool(user.role)) return false;
  if (LA.includes(user.role)) return c.type === "PLAN_CHANGE_RECOMMENDATION";
  return SENIOR.includes(user.role) && user.organisationId === c.tenantId;
}
