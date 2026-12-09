/**
 * G2: rating a child's progress against an outcome. The scale is fixed, evidence is required,
 * the home SENCo's ratings are approved straight away and everyone else's wait for the SENCo.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { createFakePrisma } from "./fake-prisma";
import { seedTwoSchools } from "./tenant-fixture";
import { isRating, MAX_EVIDENCE, mayRateOnScreen, ratingLabel } from "@/lib/ratings";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));

let currentUser: SessionUser | null = null;
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getSessionUser: vi.fn(async () => currentUser) };
});

const ratingsRoute = await import("@/app/api/outcomes/[id]/ratings/route");

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
});

const post = (body: unknown) =>
  ratingsRoute.POST(
    new Request("http://test.local/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id: "outJamie" }) }
  );

describe("rating scale", () => {
  it("accepts only the four scale codes and labels them in plain English", () => {
    expect(isRating("ON_TRACK")).toBe(true);
    expect(isRating("on_track")).toBe(false);
    expect(isRating("x")).toBe(false);
    expect(isRating(undefined)).toBe(false);
    expect(ratingLabel("NO_PROGRESS")).toBe("No progress yet");
    expect(ratingLabel("ACHIEVED")).toBe("Achieved");
    // Older free-text ratings still read sensibly.
    expect(ratingLabel("WORKING_TOWARDS")).toBe("working towards");
  });

  it("offers the form to school and partner staff, not to admins, DPOs, families or the council", () => {
    expect(mayRateOnScreen("SENCO")).toBe(true);
    expect(mayRateOnScreen("TA")).toBe(true);
    for (const r of ["SCHOOL_ADMIN", "DPO", "PARENT", "PUPIL", "LA_USER", "LA_ADMIN", "SYSTEM_ADMIN"] as const) {
      expect(mayRateOnScreen(r)).toBe(false);
    }
  });
});

describe("POST /api/outcomes/[id]/ratings", () => {
  it("refuses an unknown rating and missing or overlong evidence", async () => {
    currentUser = u.sencoA;
    let res = await post({ rating: "GREAT", evidenceRef: "Reading log" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("INVALID_RATING");

    res = await post({ rating: "ON_TRACK", evidenceRef: "   " });
    expect((await res.json()).error).toBe("EVIDENCE_REQUIRED");

    res = await post({ rating: "ON_TRACK", evidenceRef: "x".repeat(MAX_EVIDENCE + 1) });
    expect((await res.json()).error).toBe("EVIDENCE_TOO_LONG");

    expect(db.outcomeRating.rows).toHaveLength(0);
  });

  it("approves the home SENCo's rating straight away and audits it", async () => {
    currentUser = u.sencoA;
    const res = await post({ rating: "ON_TRACK", evidenceRef: "  Phonics check 32/40  " });
    expect(res.status).toBe(200);
    const { rating } = await res.json();
    expect(rating).toMatchObject({ rating: "ON_TRACK", evidenceRef: "Phonics check 32/40", status: "APPROVED", approvedById: "sencoA" });
    const audit = db.auditEvent.rows.find((e) => e.action === "RATING_CREATED");
    expect(audit).toMatchObject({ entityId: rating.id, actorId: "sencoA", tenantId: "schoolA" });
  });

  it("sends an assigned TA's rating to the SENCo for approval", async () => {
    db.pupilAssignment.rows.push({ id: "asTa", pupilId: "jamie", userId: "taA", active: true });
    currentUser = u.taA;
    const res = await post({ rating: "SOME_PROGRESS", evidenceRef: "Observed in group work" });
    expect(res.status).toBe(200);
    const { rating } = await res.json();
    expect(rating).toMatchObject({ status: "SUBMITTED", approvedById: null, proposedById: "taA" });
  });

  it("does not let an unassigned TA or a parent rate", async () => {
    currentUser = u.taA;
    expect((await post({ rating: "ON_TRACK", evidenceRef: "e" })).status).toBe(403);
    currentUser = u.parentA;
    expect((await post({ rating: "ON_TRACK", evidenceRef: "e" })).status).toBe(403);
    expect(db.outcomeRating.rows).toHaveLength(0);
  });
});
