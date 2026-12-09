import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { createFakePrisma } from "./fake-prisma";
import { seedTwoSchools } from "./tenant-fixture";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));
let currentUser: SessionUser | null = null;
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getSessionUser: vi.fn(async () => currentUser) };
});

const scheduleRoute = await import("@/app/api/provisions/[id]/schedule/route");
const provisionsRoute = await import("@/app/api/provisions/route");
const outcomeRoute = await import("@/app/api/outcomes/[id]/route");
const cronRoute = await import("@/app/api/cron/sessions/route");
const logRoute = await import("@/app/api/delivery/log/route");
const pupilsRoute = await import("@/app/api/pupils/route");
const { retireFutureSessions, carryOverSetup } = await import("@/lib/provision-setup");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://test.local/api", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const weekly = { daysOfWeek: [1, 3], startHour: 9, startMinute: 0, durationMinutes: 30 };

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.expectedSession.rows.length = 0;
  db.ehcpVersion.rows[0].status = "CURRENT";
  Object.assign(db.provisionItem.rows[0], { scheduleJson: null, assigneeUserId: null, recordingFrequency: "per_session", frequencyText: "twice weekly", wordingAsIssued: "Phonics", section: "F" });
  db.user.rows.push({ id: "ot", role: "HEALTH_PROFESSIONAL", organisationId: "schoolA", identityPool: "professional", name: "OT" });
});

describe("timetable and assignment (C1, C2, C3)", () => {
  it("creates upcoming sessions, and a later change needs a reason and keeps the past", async () => {
    as(u.sencoA);
    const first = await scheduleRoute.POST(post({ scheduleJson: weekly, assigneeUserId: "taA" }), p("provJamie"));
    expect(first.status).toBe(200);
    expect((await first.json()).expectedSessionsCreated).toBeGreaterThan(0);
    const past = { id: "past", provisionItemId: "provJamie", pupilId: "jamie", tenantId: "schoolA", startsAt: new Date("2020-01-06T09:00:00Z"), status: "NO_RECORD" };
    db.expectedSession.rows.push(past);

    const noReason = await scheduleRoute.POST(post({ scheduleJson: { ...weekly, daysOfWeek: [2] } }), p("provJamie"));
    expect(noReason.status).toBe(400);
    const changed = await scheduleRoute.POST(post({ scheduleJson: { ...weekly, daysOfWeek: [2] }, reason: "Therapist moved day" }), p("provJamie"));
    expect(changed.status).toBe(200);
    const future = db.expectedSession.rows.filter((s) => s.id !== "past");
    expect(future.every((s) => (s.startsAt as Date).getDay() === 2)).toBe(true);
    expect(db.expectedSession.rows).toContain(past);
    expect(db.auditEvent.rows.some((r) => r.action === "SCHEDULE_CHANGED")).toBe(true);
  });

  it("assigns an outside professional, who can then log only that provision (D6)", async () => {
    as(u.sencoA);
    expect((await scheduleRoute.POST(post({ scheduleJson: weekly, assigneeUserId: "ot" }), p("provJamie"))).status).toBe(200);
    expect(db.pupilAssignment.rows.some((a) => a.userId === "ot" && a.pupilId === "jamie" && a.active)).toBe(true);
    db.provisionItem.rows.push({ id: "provOther", pupilId: "jamie", tenantId: "schoolA", planVersionId: "planJamie", itemRef: "F-002", assigneeUserId: "taA" });
    as({ ...u.taA, id: "ot", role: "HEALTH_PROFESSIONAL", organisationId: "schoolA" } as SessionUser);
    const ok = await logRoute.POST(post({ pupilId: "jamie", provisionItemId: "provJamie", status: "DELIVERED", occurredAt: new Date(Date.now() - 3600_000).toISOString() }));
    expect(ok.status).toBe(200);
    const other = await logRoute.POST(post({ pupilId: "jamie", provisionItemId: "provOther", status: "DELIVERED" }));
    expect(other.status).toBe(403);
    const list = await (await pupilsRoute.GET()).json();
    expect(list.pupils.map((x: { id: string }) => x.id)).toEqual(["jamie"]);
  });

  it("refuses staff from another school and non-SENCos", async () => {
    as(u.sencoA);
    expect((await scheduleRoute.POST(post({ scheduleJson: weekly, assigneeUserId: "taB" }), p("provJamie"))).status).toBe(400);
    as(u.taA);
    expect((await scheduleRoute.POST(post({ scheduleJson: weekly }), p("provJamie"))).status).toBe(403);
  });
});

describe("school-only provision and outcome measures (C5, C7)", () => {
  it("adds labelled school-only items", async () => {
    as(u.sencoA);
    const res = await provisionsRoute.POST(post({ pupilId: "jamie", wording: "Lunch club", frequencyText: "daily" }));
    expect(res.status).toBe(200);
    const { item } = await res.json();
    expect([item.isSchoolOnly, item.itemRef, item.section]).toEqual([true, "S-001", "SCHOOL"]);
    as(u.sencoB);
    expect((await provisionsRoute.POST(post({ pupilId: "jamie", wording: "x" }))).status).toBe(403);
  });

  it("sets outcome measures without touching the wording", async () => {
    db.outcome.rows[0].wording = "Read simple sentences";
    as(u.sencoA);
    const res = await outcomeRoute.PATCH(new Request("http://t/x", { method: "PATCH", body: JSON.stringify({ baseline: "Reads CVC words", target: "Reads 2-clause sentences", reviewDate: "2027-03-01", wording: "hacked" }) }), p("outJamie"));
    expect(res.status).toBe(200);
    expect(db.outcome.rows[0]).toMatchObject({ baseline: "Reads CVC words", wording: "Read simple sentences" });
    expect((await outcomeRoute.PATCH(new Request("http://t/x", { method: "PATCH", body: JSON.stringify({ baseline: 5 }) }), p("outJamie"))).status).toBe(400);
  });
});

describe("session lifecycle (C3, J3)", () => {
  it("keeps set-up for unchanged items on a new version and retires old future sessions", async () => {
    db.provisionItem.rows.push(
      { id: "old1", pupilId: "jamie", planVersionId: "vOld", itemRef: "F-9", wordingAsIssued: "SALT", frequencyText: "weekly", assigneeUserId: "taA", scheduleJson: weekly },
      { id: "old2", pupilId: "jamie", planVersionId: "vOld", itemRef: "F-8", wordingAsIssued: "OT", frequencyText: "weekly", assigneeUserId: "taA", scheduleJson: weekly },
      { id: "new1", pupilId: "jamie", planVersionId: "vNew", itemRef: "F-9", wordingAsIssued: "SALT", frequencyText: "weekly" },
      { id: "new2", pupilId: "jamie", planVersionId: "vNew", itemRef: "F-8", wordingAsIssued: "OT", frequencyText: "twice weekly" }
    );
    expect(await carryOverSetup("vOld", "vNew")).toBe(1);
    expect(db.provisionItem.rows.find((r) => r.id === "new1")?.assigneeUserId).toBe("taA");
    expect(db.provisionItem.rows.find((r) => r.id === "new2")?.assigneeUserId).toBeUndefined();

    const soon = new Date(Date.now() + 86_400_000);
    db.expectedSession.rows.push(
      { id: "f1", provisionItemId: "old1", startsAt: soon, status: "NO_RECORD" },
      { id: "f2", provisionItemId: "old1", startsAt: soon, status: "NO_RECORD" },
      { id: "p1", provisionItemId: "old1", startsAt: new Date(Date.now() - 86_400_000), status: "NO_RECORD" }
    );
    db.deliveryRecord.rows.push({ id: "logged", expectedSessionId: "f2" });
    expect(await retireFutureSessions(["old1"], new Date())).toBe(1);
    expect(db.expectedSession.rows.map((s) => s.id).sort()).toEqual(["f2", "p1"]);
  });

  it("protects the nightly job with a secret", async () => {
    delete process.env.CRON_SECRET;
    expect((await cronRoute.POST(post({}, { Authorization: "Bearer x" }))).status).toBe(403);
    process.env.CRON_SECRET = "s3cret-value";
    expect((await cronRoute.POST(post({}, { Authorization: "Bearer wrong-value" }))).status).toBe(403);
    expect((await cronRoute.POST(post({}, { Authorization: "Bearer s3cret-value" }))).status).toBe(200);
    delete process.env.CRON_SECRET;
  });
});
