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

const delivery = await import("@/app/api/delivery/[id]/route");
const comment = await import("@/app/api/comments/[id]/route");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const req = (body: unknown) => new Request("http://t/api", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const p = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.recordHistory.rows.length = 0;
  db.pupilAssignment.rows.push({ id: "asTa", pupilId: "jamie", userId: "taA", active: true });
  Object.assign(db.deliveryRecord.rows.find((r) => r.id === "drJamie")!, { status: "DELIVERED", reason: null, note: null, approvalStatus: "APPROVED" });
  db.comment.rows.length = 0;
  db.comment.rows.push({ id: "c1", pupilId: "jamie", tenantId: "schoolA", authorId: "parentA", authorRole: "PARENT", body: "Thanks", approvalStatus: "APPROVED", createdAt: new Date("2026-11-01") });
});

describe("authors correct their own entries (D4)", () => {
  it("a TA corrects their delivery record with a reason; the old version is kept", async () => {
    as(u.sencoA);
    expect((await delivery.PATCH(req({ status: "PARTIAL", reason: "PUPIL_ABSENT", why: "x" }), p("drJamie"))).status).toBe(403);
    as(u.taA);
    expect((await delivery.PATCH(req({ status: "PARTIAL", reason: "PUPIL_ABSENT" }), p("drJamie"))).status).toBe(400);
    expect((await delivery.PATCH(req({ status: "PARTIAL", why: "Wrong button" }), p("drJamie"))).status).toBe(400);
    const res = await delivery.PATCH(req({ status: "PARTIAL", reason: "PUPIL_ABSENT", why: "Wrong button" }), p("drJamie"));
    expect(res.status).toBe(200);
    expect((await res.json()).record).toMatchObject({ status: "PARTIAL", version: 2, approvalStatus: "APPROVED" });
    expect(db.recordHistory.rows[0]).toMatchObject({ deliveryRecordId: "drJamie", version: 1, comment: "Wrong button" });
    const noted = await (await delivery.PATCH(req({ note: "Left after ten minutes", why: "Added detail" }), p("drJamie"))).json();
    expect(noted.record.approvalStatus).toBe("SUBMITTED");
  });

  it("a parent rewords their comment, which is reviewed again; the earlier wording is kept", async () => {
    as(u.parentB);
    expect((await comment.PATCH(req({ body: "Changed" }), p("c1"))).status).toBe(403);
    as(u.parentA);
    const { comment: c } = await (await comment.PATCH(req({ body: "Thank you very much" }), p("c1"))).json();
    expect(c).toMatchObject({ body: "Thank you very much", approvalStatus: "SUBMITTED" });
    expect(c.previousJson[0].body).toBe("Thanks");
    as(u.sencoA);
    expect((await comment.PATCH(req({ body: "x" }), p("c1"))).status).toBe(403);
  });
});
