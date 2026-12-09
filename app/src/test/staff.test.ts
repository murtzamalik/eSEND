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

const staffRoute = await import("@/app/api/staff/route");
const coverRoute = await import("@/app/api/staff/[id]/cover/route");
const coversRoute = await import("@/app/api/staff/covers/route");
const reassignRoute = await import("@/app/api/staff/[id]/reassign/route");
const reinviteRoute = await import("@/app/api/staff/[id]/reinvite/route");
const myDayRoute = await import("@/app/api/my-day/route");
const { endExpiredCovers } = await import("@/lib/staff");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const json = (body: unknown) => new Request("http://t/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const p = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.coverArrangement.rows.length = 0;
  db.passwordSetToken.rows.length = 0;
});

describe("inviting staff (A1, M1, M3)", () => {
  it("invites with a one-time link and never hands out LA or senior roles to the wrong person", async () => {
    as(u.sencoA);
    const ok = await staffRoute.POST(json({ rows: [{ name: "Tia Assistant", email: "Tia@School.test", role: "ta" }] }));
    expect(ok.status).toBe(200);
    const { invites } = await ok.json();
    expect(invites[0].url).toMatch(/set-password/);
    const tia = db.user.rows.find((r) => r.email === "tia@school.test");
    expect(tia).toMatchObject({ role: "TA", organisationId: "schoolA", passwordSetRequired: true });

    const bad = await staffRoute.POST(json({ rows: [{ name: "H", email: "h@x.test", role: "HEADTEACHER" }, { name: "L", email: "l@x.test", role: "LA_USER" }] }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).errors.map((e: { row: number }) => e.row)).toEqual([2, 3]);
    as(u.adminA);
    expect((await staffRoute.POST(json({ rows: [{ name: "H", email: "h@x.test", role: "HEADTEACHER" }] }))).status).toBe(200);
  });

  it("checks a whole file first and creates nobody while any row is wrong", async () => {
    as(u.sencoA);
    const existing = db.user.rows.find((r) => r.id === "taA")!.email as string;
    const csv = `name,email,role\nAmy,amy@s.test,Teacher\n,bad-email,TA\nBen,amy@s.test,TA\nCal,${existing},TA\n`;
    const form = new FormData();
    form.set("file", new File([csv], "staff.csv", { type: "text/csv" }));
    const before = db.user.rows.length;
    const res = await staffRoute.POST(new Request("http://t/api", { method: "POST", body: form }));
    const d = await res.json();
    expect(d.errors.map((e: { row: number; field: string }) => `${e.row}:${e.field}`)).toEqual(["3:name", "3:email", "4:email", "5:email"]);
    expect(db.user.rows.length).toBe(before);

    const form2 = new FormData();
    form2.set("file", new File(["name,email,role\nAmy,amy@s.test,Teacher\n"], "staff.csv"));
    form2.set("dryRun", "true");
    const dry = await (await staffRoute.POST(new Request("http://t/api", { method: "POST", body: form2 }))).json();
    expect(dry).toMatchObject({ ok: true, rows: 1 });
    expect(db.user.rows.length).toBe(before);
  });

  it("re-issues a link only for people who have not signed up, at the same school", async () => {
    as(u.sencoA);
    await staffRoute.POST(json({ rows: [{ name: "New", email: "new@s.test", role: "TEACHER" }] }));
    const id = db.user.rows.find((r) => r.email === "new@s.test")!.id as string;
    expect((await reinviteRoute.POST(json({}), p(id))).status).toBe(200);
    expect((await reinviteRoute.POST(json({}), p("taA"))).status).toBe(409);
    as(u.sencoB);
    expect((await reinviteRoute.POST(json({}), p(id))).status).toBe(403);
  });
});

describe("cover and handover (C8)", () => {
  beforeEach(() => {
    db.user.rows.push({ id: "ta2", email: "ta2@s.test", role: "TA", organisationId: "schoolA", name: "Second TA" });
    Object.assign(db.provisionItem.rows[0], { assigneeUserId: "taA" });
    db.expectedSession.rows.length = 0;
    db.expectedSession.rows.push({
      id: "today",
      pupilId: "jamie",
      provisionItemId: "provJamie",
      tenantId: "schoolA",
      startsAt: new Date(),
      endsAt: new Date(),
      status: "NO_RECORD",
    });
  });

  it("gives the cover person the absent person's sessions and pupils, then takes them away", async () => {
    as(u.sencoA);
    const until = new Date(Date.now() + 3 * 86_400_000);
    const ymd = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, "0")}-${String(until.getDate()).padStart(2, "0")}`;
    const res = await coverRoute.POST(json({ coverUserId: "ta2", until: ymd }), p("taA"));
    expect(res.status).toBe(200);
    expect(db.pupilAssignment.rows.some((a) => a.userId === "ta2" && a.pupilId === "jamie" && a.active)).toBe(true);
    expect(db.coverArrangement.rows).toHaveLength(1);

    expect((await endExpiredCovers(new Date(Date.now() + 10 * 86_400_000))) ).toBe(1);
    expect(db.pupilAssignment.rows.some((a) => a.userId === "ta2" && a.active)).toBe(false);
  });

  it("lists cover at the school and lets it end early; other schools cannot see or end it", async () => {
    as(u.sencoA);
    await coverRoute.POST(json({ coverUserId: "ta2", until: "2099-01-01" }), p("taA"));
    const id = db.coverArrangement.rows[0].id as string;
    as(u.sencoB);
    expect((await coversRoute.DELETE(new Request(`http://t/api?id=${id}`, { method: "DELETE" }))).status).toBe(404);
    expect((await coverRoute.POST(json({ coverUserId: "taB", until: "2099-01-01" }), p("taA"))).status).toBe(403);
    as(u.sencoA);
    expect((await (await coversRoute.GET()).json()).covers).toHaveLength(1);
    expect((await coversRoute.DELETE(new Request(`http://t/api?id=${id}`, { method: "DELETE" }))).status).toBe(200);
    expect((await (await coversRoute.GET()).json()).covers).toHaveLength(0);
  });

  it("hands a leaver's provision and pupils to a colleague and ends their access", async () => {
    db.pupilAssignment.rows.push({ id: "asLeaver", pupilId: "jamie", userId: "taA", active: true });
    as(u.sencoA);
    const res = await reassignRoute.POST(json({ toUserId: "ta2", revoke: true }), p("taA"));
    expect(await res.json()).toMatchObject({ items: 1, pupils: 1, revoked: true });
    expect(db.provisionItem.rows[0].assigneeUserId).toBe("ta2");
    expect(db.user.rows.find((r) => r.id === "taA")?.accessRevokedAt).toBeInstanceOf(Date);
    expect((await reassignRoute.POST(json({ toUserId: "taB" }), p("ta2"))).status).toBe(400);
  });

  it("shows the absent person's sessions in the cover person's My Day", async () => {
    db.coverArrangement.rows.push({ id: "cv", tenantId: "schoolA", absentUserId: "taA", coverUserId: "ta2", startsAt: new Date(Date.now() - 86_400_000), endsAt: new Date(Date.now() + 86_400_000), endedAt: null });
    as({ ...u.taA, id: "ta2" } as SessionUser);
    const fakeFind = db.expectedSession.findMany;
    let where: unknown;
    db.expectedSession.findMany = (async (args: { where: unknown }) => { where = args.where; return []; }) as typeof fakeFind;
    await myDayRoute.GET();
    db.expectedSession.findMany = fakeFind;
    expect(JSON.stringify(where)).toContain('"in":["ta2","taA"]');
  });
});
