import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { createFakePrisma } from "./fake-prisma";
import { seedTwoSchools } from "./tenant-fixture";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));
const { importProvisionTimetables, PROVISION_COLUMNS } = await import("@/lib/provision-import");
const { setupProgress } = await import("@/lib/setup-progress");

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
  Object.assign(db.pupil.rows.find((p) => p.id === "jamie")!, { upn: "A1", status: "ACTIVE" });
  Object.assign(db.ehcpVersion.rows.find((p) => p.id === "planJamie")!, { status: "CURRENT" });
  Object.assign(db.provisionItem.rows.find((p) => p.id === "provJamie")!, { scheduleJson: null, assigneeUserId: null });
  db.expectedSession.rows.length = 0;
});
const sheet = (...rows: string[][]) => [PROVISION_COLUMNS, ...rows];

describe("provision timetable import (M3)", () => {
  it("checks every row before saving anything", async () => {
    const r = await importProvisionTimetables(u.sencoA as SessionUser, sheet(["A1", "F-001", "taA@x", "Mon, Wed", "09:30", "30"], ["ZZZ", "F-009", "", "Sat", "25:00", "2"]), false);
    expect(r.ok).toBe(false);
    expect(r.saved).toBe(0);
    expect(r.results[1].errors.length).toBeGreaterThanOrEqual(3);
    expect(db.provisionItem.rows.find((p) => p.id === "provJamie")?.scheduleJson).toBeNull();
  });

  it("sets the timetable and creates sessions when all rows are valid; refuses existing timetables", async () => {
    const r = await importProvisionTimetables(u.sencoA as SessionUser, sheet(["A1", "F-001", "", "Mon, Wed", "09:30", "30"]), false);
    expect(r).toMatchObject({ ok: true, saved: 1 });
    expect(db.provisionItem.rows.find((p) => p.id === "provJamie")?.scheduleJson).toMatchObject({ daysOfWeek: [1, 3], startHour: 9, startMinute: 30, durationMinutes: 30 });
    const again = await importProvisionTimetables(u.sencoA as SessionUser, sheet(["A1", "F-001", "", "Mon", "09:30", "30"]), true);
    expect(again.results[0].errors[0]).toContain("already has a timetable");
    const missing = await importProvisionTimetables(u.sencoA as SessionUser, [["UPN"]], true);
    expect(missing.missingColumns).toContain("Provision ref");
  });

  it("other schools' pupils are never matched", async () => {
    const r = await importProvisionTimetables(u.sencoB as SessionUser, sheet(["A1", "F-001", "", "Mon", "09:30", "30"]), true);
    expect(r.results[0].errors[0]).toContain("No current pupil");
  });
});

describe("set-up checklist (M1)", () => {
  it("reports progress from what the school has done", async () => {
    const steps = await setupProgress("schoolA");
    expect(steps.find((s) => s.key === "pupils")?.done).toBe(true);
    expect(steps.find((s) => s.key === "plans")?.done).toBe(true);
    expect(steps.find((s) => s.key === "provision")?.done).toBe(false);
  });
});
