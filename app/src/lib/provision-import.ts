import { addWeeks, startOfDay } from "date-fns";
import { prisma } from "./db";
import { requireAssignee } from "./authz";
import { regenerateExpectedSessions } from "./sessions-engine";
import { HORIZON_WEEKS } from "./provision-setup";
import { rowsToObjects, type SheetRows } from "./spreadsheet";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth";

/**
 * M3: set up many provision timetables at once from a spreadsheet, validated before anything is saved.
 * PLACEHOLDER layout until a standard one is agreed (Q24). Columns:
 *   UPN | Provision ref | Assigned to (email) | Days (e.g. Mon, Wed) | Start time (HH:MM) | Minutes
 * Only items without a timetable are set here; changing an existing timetable needs a reason, on the pupil page.
 */
export const PROVISION_COLUMNS = ["UPN", "Provision ref", "Assigned to", "Days", "Start time", "Minutes"];
const DAYS: Record<string, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5 };

export type ProvisionRowResult = { row: number; ok: boolean; errors: string[] };

export async function importProvisionTimetables(actor: SessionUser, rows: SheetRows, dryRun: boolean) {
  const tenantId = actor.organisationId!;
  const objects = rowsToObjects(rows);
  const missing = PROVISION_COLUMNS.filter((c) => !(rows[0] ?? []).map((h) => String(h ?? "").trim()).includes(c));
  if (missing.length) return { ok: false, missingColumns: missing, results: [] as ProvisionRowResult[], saved: 0 };
  const results: ProvisionRowResult[] = [];
  const ready: { itemId: string; pupilId: string; assigneeUserId: string | null; schedule: { daysOfWeek: number[]; startHour: number; startMinute: number; durationMinutes: number } }[] = [];
  const seen = new Set<string>();
  for (const [i, o] of objects.entries()) {
    const errors: string[] = [];
    const upn = String(o["UPN"] ?? "").trim();
    const ref = String(o["Provision ref"] ?? "").trim();
    const pupil = upn ? await prisma.pupil.findFirst({ where: { tenantId, upn, status: "ACTIVE" } }) : null;
    if (!pupil) errors.push("No current pupil at this school with that UPN");
    const plan = pupil ? await prisma.ehcpVersion.findFirst({ where: { pupilId: pupil.id, status: "CURRENT" } }) : null;
    if (pupil && !plan) errors.push("The pupil has no current plan");
    const item = plan ? await prisma.provisionItem.findFirst({ where: { pupilId: pupil!.id, planVersionId: plan.id, itemRef: ref } }) : null;
    if (plan && !item) errors.push(`No provision ${ref || "(blank)"} in the current plan`);
    if (item?.scheduleJson) errors.push("This provision already has a timetable; change it on the pupil page");
    if (item && seen.has(item.id)) errors.push("The same provision appears twice");
    const days = String(o["Days"] ?? "")
      .split(/[,;/\s]+/)
      .filter(Boolean)
      .map((d) => DAYS[d.slice(0, 3).toLowerCase()]);
    if (!days.length || days.some((d) => !d)) errors.push("Days must be weekdays, such as Mon, Wed");
    const time = /^(\d{1,2}):(\d{2})$/.exec(String(o["Start time"] ?? "").trim());
    const hour = time ? Number(time[1]) : NaN;
    const minute = time ? Number(time[2]) : NaN;
    if (!time || hour < 6 || hour > 19 || minute > 59) errors.push("Start time must be between 06:00 and 19:59");
    const minutes = Number(o["Minutes"]);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) errors.push("Minutes must be a whole number from 5 to 480");
    let assigneeUserId: string | null = null;
    const email = String(o["Assigned to"] ?? "").trim().toLowerCase();
    if (email) {
      const person = await prisma.user.findUnique({ where: { email } });
      if (!person) errors.push("Nobody with that email");
      else if (pupil) {
        try {
          await requireAssignee(person.id, pupil);
          assigneeUserId = person.id;
        } catch {
          errors.push("That person cannot be given this pupil's provision");
        }
      }
    }
    if (item) seen.add(item.id);
    results.push({ row: i + 2, ok: !errors.length, errors });
    if (!errors.length) ready.push({ itemId: item!.id, pupilId: pupil!.id, assigneeUserId, schedule: { daysOfWeek: [...new Set(days)].sort(), startHour: hour, startMinute: minute, durationMinutes: minutes } });
  }
  const ok = results.every((r) => r.ok) && results.length > 0;
  if (dryRun || !ok) return { ok, missingColumns: [], results, saved: 0 };
  const today = startOfDay(new Date());
  for (const r of ready) {
    await prisma.provisionItem.update({
      where: { id: r.itemId },
      data: { assigneeUserId: r.assigneeUserId, oversightUserId: actor.id, scheduleJson: r.schedule, scheduleEffective: today, recordingFrequency: "per_session" },
    });
    await regenerateExpectedSessions({ provisionItemId: r.itemId, from: today, to: addWeeks(today, HORIZON_WEEKS) });
  }
  await writeAudit({ tenantId, actorId: actor.id, actorRole: actor.role, action: "PROVISION_TIMETABLES_IMPORTED", entityType: "Organisation", entityId: tenantId, after: { count: ready.length } });
  return { ok, missingColumns: [], results, saved: ready.length };
}
