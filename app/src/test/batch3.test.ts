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

const calendarRoute = await import("@/app/api/calendar/exceptions/route");
const blocksRoute = await import("@/app/api/pupils/[id]/blocks/route");
const actionsRoute = await import("@/app/api/actions/route");
const expiryRoute = await import("@/app/api/staff/[id]/expiry/route");
const dashboardRoute = await import("@/app/api/pupils/[id]/dashboard/route");

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.expectedSession.rows.length = 0;
  db.calendarException.rows.length = 0;
  db.accessBlock.rows.length = 0;
  db.actionItem.rows.length = 0;
});
const as = (user: SessionUser) => (currentUser = user);
const req = (method: string, body?: unknown, query = "") =>
  new Request(`http://test.local/api?${query}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const local = (h: number) => new Date(2026, 10, 16, h, 0, 0); // Monday 16 Nov 2026, local time

describe("calendar exceptions (C4)", () => {
  beforeEach(() => {
    db.expectedSession.rows.push(
      { id: "s1", pupilId: "jamie", tenantId: "schoolA", provisionItemId: "provJamie", startsAt: local(9), endsAt: local(10), status: "NO_RECORD", exceptionLabel: null },
      { id: "s2", pupilId: "jamie", tenantId: "schoolA", provisionItemId: "provJamie", startsAt: local(13), endsAt: local(14), status: "NO_RECORD", exceptionLabel: null },
      { id: "s3", pupilId: "bea", tenantId: "schoolB", provisionItemId: "provBea", startsAt: local(9), endsAt: local(10), status: "NO_RECORD", exceptionLabel: null }
    );
    db.deliveryRecord.rows.push({ id: "logged", pupilId: "jamie", tenantId: "schoolA", expectedSessionId: "s2" });
  });

  it("cancels unlogged sessions that day at the caller's school only, and restores them on removal", async () => {
    as(u.adminA);
    const res = await calendarRoute.POST(req("POST", { date: "2026-11-16", type: "INSET" }));
    expect(res.status).toBe(200);
    expect((await res.json()).cancelledSessions).toBe(1);
    const status = (id: string) => db.expectedSession.rows.find((r) => r.id === id)?.status;
    expect([status("s1"), status("s2"), status("s3")]).toEqual(["CANCELLED", "NO_RECORD", "NO_RECORD"]);

    const id = db.calendarException.rows[0].id as string;
    as(u.sencoB);
    expect((await calendarRoute.DELETE(req("DELETE", undefined, `id=${id}`))).status).toBe(404);
    as(u.adminA);
    const del = await calendarRoute.DELETE(req("DELETE", undefined, `id=${id}`));
    expect((await del.json()).restoredSessions).toBe(1);
    expect(status("s1")).toBe("NO_RECORD");
  });

  it("rejects unknown types, bad dates and roles that do not manage the calendar", async () => {
    as(u.adminA);
    expect((await calendarRoute.POST(req("POST", { date: "2026-11-16", type: "PARTY" }))).status).toBe(400);
    expect((await calendarRoute.POST(req("POST", { date: "soon", type: "INSET" }))).status).toBe(400);
    as(u.taA);
    expect((await calendarRoute.POST(req("POST", { date: "2026-11-16", type: "INSET" }))).status).toBe(403);
    as(u.parentA);
    expect((await calendarRoute.GET(req("GET"))).status).toBe(403);
  });
});

describe("access blocks (A4)", () => {
  it("lets the home SENCo block an adult; the block looks like ordinary no-access and the reason stays private", async () => {
    as(u.sencoA);
    const res = await blocksRoute.POST(req("POST", { userId: "parentA", reason: "court order" }), p("jamie"));
    expect(res.status).toBe(200);
    as(u.parentA);
    const denied = await dashboardRoute.GET(req("GET"), p("jamie"));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ error: "FORBIDDEN" });
    expect(JSON.stringify(db.auditEvent.rows)).not.toContain("court order");
    as(u.dpoA);
    const list = await (await blocksRoute.GET(req("GET"), p("jamie"))).json();
    expect(list.blocks[0].reasonInternal).toBe("court order");
  });

  it("refuses other roles, other schools, self-blocks and missing reasons", async () => {
    as(u.adminA);
    expect((await blocksRoute.GET(req("GET"), p("jamie"))).status).toBe(403);
    as(u.sencoB);
    expect((await blocksRoute.POST(req("POST", { userId: "taA", reason: "x" }), p("jamie"))).status).toBe(403);
    as(u.sencoA);
    expect((await blocksRoute.POST(req("POST", { userId: "sencoA", reason: "x" }), p("jamie"))).status).toBe(400);
    expect((await blocksRoute.POST(req("POST", { userId: "taA" }), p("jamie"))).status).toBe(400);
  });

  it("lifts a block", async () => {
    as(u.sencoA);
    await blocksRoute.POST(req("POST", { userId: "parentA", reason: "temporary" }), p("jamie"));
    const id = db.accessBlock.rows[0].id as string;
    expect((await blocksRoute.DELETE(req("DELETE", undefined, `blockId=${id}`), p("jamie"))).status).toBe(200);
    as(u.parentA);
    expect((await dashboardRoute.GET(req("GET"), p("jamie"))).status).toBe(200);
  });
});

describe("actions from gaps (F2)", () => {
  beforeEach(() => {
    db.expectedSession.rows.push(
      { id: "gapJamie", pupilId: "jamie", tenantId: "schoolA", status: "NO_RECORD" },
      { id: "gapBea", pupilId: "bea", tenantId: "schoolB", status: "NO_RECORD" }
    );
  });

  it("creates an action linked to the pupil's own gap and can close it", async () => {
    as(u.sencoA);
    const res = await actionsRoute.POST(req("POST", { pupilId: "jamie", gapRef: "gapJamie", title: "Chase TA", dueDate: "2026-12-20" }));
    expect(res.status).toBe(200);
    const { action } = await res.json();
    expect(action.gapRef).toBe("gapJamie");
    expect((await actionsRoute.PATCH(req("PATCH", { id: action.id, status: "DONE" }))).status).toBe(200);
    const list = await (await actionsRoute.GET(req("GET", undefined, "pupilId=jamie"))).json();
    expect(list.actions[0].status).toBe("DONE");
  });

  it("refuses a gap that belongs to another pupil, and empty titles", async () => {
    as(u.sencoA);
    expect((await actionsRoute.POST(req("POST", { pupilId: "jamie", gapRef: "gapBea", title: "x", dueDate: "2026-12-20" }))).status).toBe(400);
    expect((await actionsRoute.POST(req("POST", { pupilId: "jamie", title: " ", dueDate: "2026-12-20" }))).status).toBe(400);
    as(u.parentA);
    expect((await actionsRoute.GET(req("GET", undefined, "pupilId=jamie"))).status).toBe(403);
  });
});

describe("access expiry (A6)", () => {
  it("lets the school set an expiry for its own staff only, ending sessions when already past", async () => {
    as(u.sencoA);
    expect((await expiryRoute.PUT(req("PUT", { expiresAt: "2027-07-20" }), p("taA"))).status).toBe(200);
    expect(db.user.rows.find((r) => r.id === "taA")?.accessExpiresAt).toBeInstanceOf(Date);
    expect((await expiryRoute.PUT(req("PUT", { expiresAt: "2020-01-01" }), p("taA"))).status).toBe(200);
    expect(db.session.rows.filter((s) => s.userId === "taA").every((s) => s.revokedAt)).toBe(true);
    expect((await expiryRoute.PUT(req("PUT", { expiresAt: "nonsense" }), p("taA"))).status).toBe(400);
    as(u.sencoB);
    expect((await expiryRoute.PUT(req("PUT", { expiresAt: null }), p("taA"))).status).toBe(403);
  });
});
