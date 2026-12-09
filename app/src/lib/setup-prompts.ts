import type { ProvisionItem } from "@prisma/client";
import { prisma } from "./db";
import { compareProvisions, provisionsOf } from "./plan-compare";

const WORDS: Record<string, number> = { once: 1, one: 1, twice: 2, two: 2, three: 3, thrice: 3, four: 4, five: 5 };

/**
 * Sessions per week implied by plan wording such as "3 x 30 minutes weekly", "twice a week",
 * "daily". Returns null when the wording gives no clear weekly count (termly, as needed, etc.).
 */
export function weeklySessionsFromWording(text: string | null | undefined): number | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/\b(daily|every day|each day)\b/.test(t)) return 5;
  const m =
    t.match(/\b(\d+|once|one|twice|two|three|thrice|four|five)\s*(?:x|×|times|sessions?|lessons?)\s*(?:of\s+)?(?:\d+\s*(?:mins?|minutes?|hours?|hrs?)\s*)?(?:a|per|each|every)\s+week/) ||
    t.match(/\b(\d+|once|one|twice|two|three|thrice|four|five)\s*(?:of\s+\d+\s*(?:mins?|minutes?|hours?)\s*)?(?:a|per|each|every)\s+week/) ||
    t.match(/\b(\d+|once|one|twice|two|three|thrice|four|five)\s*(?:x|times)\b[^.;]*\bweekly\b/) ||
    t.match(/\b(once|twice)\s+weekly\b/);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : WORDS[m[1]];
    return n > 0 && n <= 10 ? n : null;
  }
  // "15 hours per week" or "90 minutes a week" is a total amount of time, not a number of sessions
  if (/\d+\s*(?:mins?|minutes?|hours?|hrs?)\s*(?:a|per|each|every)\s+week/.test(t)) return null;
  if (/\b(weekly|every week|each week|a week|per week)\b/.test(t)) return 1;
  return null;
}

/** C6: the school timetable gives a different number of weekly sessions from the plan wording. */
export function scheduleDiffersFromPlan(item: Pick<ProvisionItem, "frequencyText" | "scheduleJson">): { planned: number; scheduled: number } | null {
  const planned = weeklySessionsFromWording(item.frequencyText);
  const days = (item.scheduleJson as { daysOfWeek?: number[] } | null)?.daysOfWeek;
  if (planned === null || !Array.isArray(days)) return null;
  return days.length === planned ? null : { planned, scheduled: days.length };
}

export type SetupPrompt = { itemRef: string; kind: "assign" | "schedule" | "changed" | "removed" | "differs"; text: string };

/**
 * What the school needs to update in its delivery set-up for the current plan (J3): unassigned or
 * untimetabled provision, items changed or removed since the previous version, and timetables that
 * no longer match the plan wording (C6).
 */
export async function deliverySetupPrompts(pupilId: string): Promise<SetupPrompt[]> {
  const versions = await prisma.ehcpVersion.findMany({ where: { pupilId } });
  const current = versions.find((v) => v.status === "CURRENT");
  if (!current) return [];
  const items = await prisma.provisionItem.findMany({ where: { pupilId, planVersionId: current.id } });
  const out: SetupPrompt[] = [];

  const previous = versions
    .filter((v) => v.versionNumber < current.versionNumber && v.status === "SUPERSEDED")
    .sort((a, b) => b.versionNumber - a.versionNumber)[0];
  if (previous) {
    const prevItems = await prisma.provisionItem.findMany({ where: { pupilId, planVersionId: previous.id } });
    for (const c of compareProvisions(provisionsOf(previous, prevItems), provisionsOf(current, items))) {
      if (c.kind === "removed") out.push({ itemRef: c.itemRef, kind: "removed", text: `${c.itemRef} is no longer in the plan: stop its sessions and tell the staff involved.` });
      if (c.kind === "changed") out.push({ itemRef: c.itemRef, kind: "changed", text: `${c.itemRef} changed in v${current.versionNumber} (${c.fields.join(", ")}): check its timetable and who delivers it.` });
      if (c.kind === "added") out.push({ itemRef: c.itemRef, kind: "changed", text: `${c.itemRef} is new in v${current.versionNumber}: set it up.` });
    }
  }
  for (const p of items) {
    if (!p.assigneeUserId) out.push({ itemRef: p.itemRef, kind: "assign", text: `${p.itemRef} has nobody assigned to deliver and record it.` });
    if (!p.scheduleJson && p.recordingFrequency !== "as_needed") out.push({ itemRef: p.itemRef, kind: "schedule", text: `${p.itemRef} has no timetable, so missed sessions cannot be spotted.` });
    const d = scheduleDiffersFromPlan(p);
    if (d) out.push({ itemRef: p.itemRef, kind: "differs", text: `${p.itemRef}: the plan says ${d.planned} a week but the timetable has ${d.scheduled}.` });
  }
  return out;
}
