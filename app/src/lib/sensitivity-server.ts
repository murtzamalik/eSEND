import { prisma } from "./db";
import type { SessionUser } from "./auth";
import { currentConsent } from "./attachments";
import { classAccess, MH_DETAIL_CONSENT, maskedText, type Viewer } from "./sensitivity";

/**
 * The viewer as the sensitivity rules see them. A school with no named designated safeguarding lead
 * falls back to its headteacher, so safeguarding concerns always reach someone (R1).
 */
export async function viewerFor(user: Pick<SessionUser, "id" | "role" | "organisationId">): Promise<Viewer> {
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { designatedSafeguardingLead: true } });
  let isDsl = row?.designatedSafeguardingLead === true;
  if (!isDsl && user.role === "HEADTEACHER" && user.organisationId) isDsl = !(await hasNamedDsl(user.organisationId));
  return { id: user.id, role: user.role, organisationId: user.organisationId, isDsl };
}

export async function hasNamedDsl(schoolId: string) {
  return Boolean(await prisma.user.findFirst({ where: { organisationId: schoolId, designatedSafeguardingLead: true, accessRevokedAt: null } }));
}

/** Named DSLs at a school; the headteacher(s) when none is named. */
export async function safeguardingLeads(schoolId: string) {
  const dsl = await prisma.user.findMany({ where: { organisationId: schoolId, designatedSafeguardingLead: true, accessRevokedAt: null }, select: { id: true } });
  if (dsl.length) return { ids: dsl.map((u) => u.id), named: true };
  const heads = await prisma.user.findMany({ where: { organisationId: schoolId, role: "HEADTEACHER", accessRevokedAt: null }, select: { id: true } });
  return { ids: heads.map((u) => u.id), named: false };
}

export async function mhDetailConsent(pupilId: string) {
  const c = await currentConsent(pupilId, MH_DETAIL_CONSENT);
  return Boolean(c?.granted && !c.withdrawnAt);
}

/**
 * Apply a record's class for this viewer: null when they must not know it exists, otherwise the text they
 * may read (full, summary or a "restricted" placeholder) and whether it was cut down.
 */
export function readableText(v: Viewer, rec: { sensitivity?: string | null; authorId?: string | null; body: string; summary?: string | null }, ctx: { pupilTenantId: string; mhDetailConsent?: boolean }) {
  const access = classAccess(v, rec.sensitivity, { pupilTenantId: ctx.pupilTenantId, authorId: rec.authorId, mhDetailConsent: ctx.mhDetailConsent });
  if (access === "none") return null;
  if (access === "full") return { text: rec.body, restricted: false, access };
  if (access === "summary" && rec.summary) return { text: `Summary: ${rec.summary}`, restricted: true, access };
  return { text: maskedText(rec.sensitivity), restricted: true, access };
}
