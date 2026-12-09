/**
 * Regression tests for the cross-school exploits found in the handover review:
 * a SENCo at School B must not be able to attach/activate an EHCP for School A's pupil,
 * export that pupil's data, revoke School A users, or touch School A records by id.
 */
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
// Never write uploads to disk from tests.
vi.mock("@/lib/storage", () => ({
  scanUpload: vi.fn(async () => ({ clean: true, engine: "test" })),
  storeOriginal: vi.fn(async () => ({ key: "test/key", checksumSha256: "abc" })),
}));

const importRoute = await import("@/app/api/plans/import/route");
const activateRoute = await import("@/app/api/plans/[id]/activate/route");
const amendRoute = await import("@/app/api/plans/amend/route");
const sarRoute = await import("@/app/api/dpo/sar/[pupilId]/route");
const revokeRoute = await import("@/app/api/access/revoke/route");
const accessRoute = await import("@/app/api/pupils/[id]/access/route");
const deliveryLogRoute = await import("@/app/api/delivery/log/route");
const deliveryReviewRoute = await import("@/app/api/delivery/review/route");
const scheduleRoute = await import("@/app/api/provisions/[id]/schedule/route");
const ratingsRoute = await import("@/app/api/outcomes/[id]/ratings/route");
const concernsRoute = await import("@/app/api/concerns/route");
const reportsRoute = await import("@/app/api/reports/route");
const reviewsRoute = await import("@/app/api/reviews/route");
const commentsRoute = await import("@/app/api/comments/route");
const observationsRoute = await import("@/app/api/observations/route");
const actionsRoute = await import("@/app/api/actions/route");
const dashboardRoute = await import("@/app/api/pupils/[id]/dashboard/route");

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
});

const json = (body: unknown) =>
  new Request("http://test.local/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
const as = (user: SessionUser) => {
  currentUser = user;
};

describe("cross-school attacks by School B's SENCo are refused", () => {
  beforeEach(() => as(u.sencoB));

  it("cannot attach an EHCP to School A's pupil", async () => {
    const fd = new FormData();
    fd.set("pupilId", "jamie");
    fd.set("file", new File(["EHCP"], "plan.txt"));
    const before = db.ehcpVersion.rows.length;
    const res = await importRoute.POST(new Request("http://test.local/api", { method: "POST", body: fd }));
    expect(res.status).toBe(403);
    expect(db.ehcpVersion.rows.length).toBe(before);
  });

  it("cannot activate School A's plan", async () => {
    const res = await activateRoute.POST(json({}), params({ id: "planJamie" }));
    expect(res.status).toBe(403);
    expect(db.ehcpVersion.rows.find((p) => p.id === "planJamie")?.status).toBe("AWAITING_ACTIVATION");
    expect(db.provisionItem.rows.filter((p) => p.pupilId === "jamie")).toHaveLength(1);
  });

  it("cannot export School A's pupil (SAR)", async () => {
    const res = await sarRoute.GET(new Request("http://test.local"), params({ pupilId: "jamie" }));
    expect(res.status).toBe(403);
    expect(db.auditEvent.rows.some((e) => e.action === "SAR_EXPORT")).toBe(false);
  });

  it("cannot revoke a School A user's access", async () => {
    const res = await revokeRoute.POST(json({ userId: "sencoA" }));
    expect(res.status).toBe(403);
    expect(db.session.rows.find((s) => s.userId === "sencoA")?.revokedAt).toBeNull();
    expect(db.user.rows.find((x) => x.id === "sencoA")?.accessRevokedAt).toBeNull();
  });

  it("cannot read or change School A's access list or link parents", async () => {
    expect((await accessRoute.GET(new Request("http://t"), params({ id: "jamie" }))).status).toBe(403);
    const put = new Request("http://t", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentEmails: ["attacker@example.com"] }),
    });
    expect((await accessRoute.PUT(put, params({ id: "jamie" }))).status).toBe(403);
    expect(db.user.rows.some((x) => x.email === "attacker@example.com")).toBe(false);
  });

  it("cannot approve, schedule, rate, escalate, report on or review School A records", async () => {
    expect((await deliveryReviewRoute.POST(json({ recordId: "drJamie", decision: "APPROVE" }))).status).toBe(403);
    expect(db.deliveryRecord.rows[0].approvalStatus).toBe("SUBMITTED");

    const sched = json({ scheduleJson: { daysOfWeek: [1], startHour: 9, startMinute: 0, durationMinutes: 30 } });
    expect((await scheduleRoute.POST(sched, params({ id: "provJamie" }))).status).toBe(403);

    expect((await ratingsRoute.POST(json({ rating: "x", evidenceRef: "e" }), params({ id: "outJamie" }))).status).toBe(403);
    expect((await concernsRoute.POST(json({ escalateId: "conJamie" }))).status).toBe(403);
    expect((await concernsRoute.POST(json({ pupilId: "jamie", body: "x" }))).status).toBe(403);
    expect((await reportsRoute.POST(json({ addendumTo: "repJamie", body: "x" }))).status).toBe(403);
    expect((await reportsRoute.POST(json({ pupilId: "jamie", body: "x", frequency: "ad_hoc" }))).status).toBe(403);
    expect((await reviewsRoute.POST(json({ freezeId: "packJamie" }))).status).toBe(403);
    expect((await reviewsRoute.POST(json({ pupilId: "jamie", meetingDate: "2026-12-20" }))).status).toBe(403);
    expect((await commentsRoute.POST(json({ pupilId: "jamie", body: "x" }))).status).toBe(403);
    expect((await observationsRoute.POST(json({ pupilId: "jamie", body: "x" }))).status).toBe(403);
    expect((await actionsRoute.POST(json({ pupilId: "jamie", title: "x", dueDate: "2027-01-01" }))).status).toBe(403);
    expect((await dashboardRoute.GET(new Request("http://t"), params({ id: "jamie" }))).status).toBe(403);

    expect(db.concern.rows).toHaveLength(1);
    expect(db.comment.rows).toHaveLength(0);
    expect(db.observation.rows).toHaveLength(0);
    expect(db.actionItem.rows).toHaveLength(0);
    expect(db.reviewPack.rows.find((p) => p.id === "packJamie")?.status).toBeUndefined();
  });

  it("cannot log delivery against School A's provision via its own pupil", async () => {
    const res = await deliveryLogRoute.POST(
      json({ pupilId: "bea", provisionItemId: "provJamie", status: "DELIVERED" })
    );
    expect(res.status).toBe(400);
    expect(db.deliveryRecord.rows).toHaveLength(1);
  });
});

describe("other tenants and roles", () => {
  it("an LA user cannot amend a plan for a school outside their LA", async () => {
    as(u.la2);
    const res = await amendRoute.POST(json({ pupilId: "jamie", reason: "x", effectiveDate: "2026-12-01", changes: [] }));
    expect(res.status).toBe(403);
  });

  it("a parent cannot write school records for their own child", async () => {
    as(u.parentA);
    expect((await observationsRoute.POST(json({ pupilId: "jamie", body: "x" }))).status).toBe(403);
    expect((await deliveryLogRoute.POST(json({ pupilId: "jamie", provisionItemId: "provJamie", status: "DELIVERED" }))).status).toBe(403);
  });

  it("a parent's comment is held for approval and pinned to the parent audience", async () => {
    as(u.parentA);
    const res = await commentsRoute.POST(json({ pupilId: "jamie", body: "hello", audience: "STAFF" }));
    expect(res.status).toBe(200);
    expect(db.comment.rows[0]).toMatchObject({ tenantId: "schoolA", audience: "PARENT", approvalStatus: "SUBMITTED" });
  });
});

describe("the home school still works", () => {
  beforeEach(() => as(u.sencoA));

  it("School A's SENCo can activate School A's plan", async () => {
    const res = await activateRoute.POST(json({}), params({ id: "planJamie" }));
    expect(res.status).toBe(200);
    expect(db.ehcpVersion.rows.find((p) => p.id === "planJamie")?.status).toBe("CURRENT");
  });

  it("an imported plan is filed under the pupil's school", async () => {
    as(u.la1);
    const fd = new FormData();
    fd.set("pupilId", "jamie");
    fd.set("file", new File(["EHCP"], "plan.txt"));
    const res = await importRoute.POST(new Request("http://test.local/api", { method: "POST", body: fd }));
    expect(res.status).toBe(200);
    const created = db.ehcpVersion.rows.find((p) => p.id !== "planJamie");
    expect(created).toMatchObject({ pupilId: "jamie", tenantId: "schoolA" });
  });

  it("School A's SENCo can revoke a School A TA, and comments land in the pupil's school", async () => {
    expect((await revokeRoute.POST(json({ userId: "taA" }))).status).toBe(200);
    expect(db.session.rows.find((s) => s.userId === "taA")?.revokedAt).toBeInstanceOf(Date);
    expect((await commentsRoute.POST(json({ pupilId: "jamie", body: "ok" }))).status).toBe(200);
    expect(db.comment.rows[0].tenantId).toBe("schoolA");
  });

  it("linking a parent returns an invite link, not a password", async () => {
    const put = new Request("http://t", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentEmails: ["second.parent@example.com"] }),
    });
    const res = await accessRoute.PUT(put, params({ id: "jamie" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.invites[0].email).toBe("second.parent@example.com");
    expect(body.invites[0].url).toMatch(/\/set-password\?token=/);
    const parent = body.parents.find((p: { email: string }) => p.email === "second.parent@example.com");
    expect(parent.activated).toBe(false);
  });
});
