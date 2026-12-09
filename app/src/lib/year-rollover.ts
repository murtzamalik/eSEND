import { prisma } from "./db";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth";

/**
 * Next year group for the formats schools use: "Reception"/"R", "Nursery", "Year 4", "Y4", "4".
 * Returns null when the text is not recognised, so nothing is guessed.
 */
export function nextYearGroup(current: string | null | undefined): string | null {
  const t = (current ?? "").trim();
  if (!t) return null;
  if (/^(nursery|n)$/i.test(t)) return "Reception";
  if (/^(reception|rec|r|yr?\s*r)$/i.test(t)) return "Year 1";
  const m = /^(year|yr|y)?\s*(\d{1,2})$/i.exec(t);
  if (!m) return null;
  const n = Number(m[2]) + 1;
  if (n > 14) return null;
  if (!m[1]) return String(n);
  return /^y$/i.test(m[1]) ? `Y${n}` : `Year ${n}`;
}

export type RolloverPlan = { pupilId: string; name: string; from: string | null; to: string | null; leaver: boolean }[];

/** Preview: how each active pupil's year group will change. `finalYear` pupils are marked as leavers. */
export async function planRollover(tenantId: string, finalYear: string): Promise<RolloverPlan> {
  const pupils = await prisma.pupil.findMany({ where: { tenantId, status: "ACTIVE" } });
  const last = finalYear.trim().toLowerCase();
  return pupils
    .map((p) => {
      const leaver = (p.yearGroup ?? "").trim().toLowerCase() === last;
      return { pupilId: p.id, name: p.preferredName || p.legalName, from: p.yearGroup, to: leaver ? null : nextYearGroup(p.yearGroup), leaver };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * M2: move every pupil up a year. Records, plans and history are untouched. Leavers are kept, marked LEFT,
 * so their records stay available for transfer and retention. Optionally ends staff-to-pupil assignments
 * so the new year's TAs can be set. Pupils whose year group is not recognised are left alone and listed.
 */
export async function applyRollover(actor: SessionUser, finalYear: string, endAssignments: boolean) {
  const tenantId = actor.organisationId!;
  const plan = await planRollover(tenantId, finalYear);
  let moved = 0;
  let left = 0;
  const skipped: string[] = [];
  for (const p of plan) {
    if (p.leaver) {
      await prisma.pupil.update({ where: { id: p.pupilId }, data: { status: "LEFT", leftAt: new Date() } });
      left++;
    } else if (p.to) {
      await prisma.pupil.update({ where: { id: p.pupilId }, data: { yearGroup: p.to } });
      moved++;
    } else skipped.push(p.name);
  }
  let assignmentsEnded = 0;
  if (endAssignments) {
    const staff = await prisma.user.findMany({ where: { organisationId: tenantId, role: { in: ["TA", "TEACHER"] } }, select: { id: true } });
    const ids = plan.map((p) => p.pupilId);
    if (ids.length && staff.length) {
      const r = await prisma.pupilAssignment.updateMany({
        where: { pupilId: { in: ids }, userId: { in: staff.map((s) => s.id) }, active: true },
        data: { active: false },
      });
      assignmentsEnded = r.count;
    }
  }
  await writeAudit({ tenantId, actorId: actor.id, actorRole: actor.role, action: "YEAR_ROLLOVER", entityType: "Organisation", entityId: tenantId, after: { moved, left, skipped: skipped.length, assignmentsEnded, finalYear } });
  return { moved, left, skipped, assignmentsEnded };
}
