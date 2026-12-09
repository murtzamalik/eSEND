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

const voice = await import("@/app/api/pupil-voice/route");
const approvals = await import("@/app/api/approvals/route");
const notifications = await import("@/app/api/notifications/route");
const prefs = await import("@/app/api/notifications/preferences/route");
const observations = await import("@/app/api/observations/route");
const comments = await import("@/app/api/comments/route");
const { notify, notifyOverdue } = await import("@/lib/notify");
const { pupilSummary } = await import("@/lib/pupil-summary");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const post = (body: unknown, method = "POST") => new Request("http://t/api", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const queue = async () => (await (await approvals.GET()).json()).items as { kind: string; id: string; sensitive: boolean }[];

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  for (const m of [db.pupilVoice, db.notification, db.notificationPreference, db.observation, db.comment, db.deliveryRecord, db.outcomeRating]) m.rows.length = 0;
  db.pupilAssignment.rows.push({ id: "as1", pupilId: "jamie", userId: "taA", active: true });
});

describe("pupil voice (H3)", () => {
  it("records who helped, waits for approval, then families see it", async () => {
    as(u.taA);
    expect((await voice.POST(post({ pupilId: "jamie", body: "I like lunch club", method: "SPOKEN" }))).status).toBe(400);
    const res = await voice.POST(post({ pupilId: "jamie", body: "I like lunch club", method: "SPOKEN", helpedBy: "TA wrote it down" }));
    const { entry } = await res.json();
    expect(entry).toMatchObject({ approvalStatus: "SUBMITTED", helpedBy: "TA wrote it down", recordedByRole: "TA" });

    as(u.parentA);
    expect((await (await voice.GET(new Request("http://t/api?pupilId=jamie"))).json()).entries).toHaveLength(0);
    as(u.sencoA);
    const items = await queue();
    expect(items[0]).toMatchObject({ kind: "voice", sensitive: true });
    expect((await approvals.POST(post({ kind: "voice", id: entry.id, decision: "APPROVE" }))).status).toBe(400);
    expect((await approvals.POST(post({ kind: "voice", id: entry.id, decision: "APPROVE", checked: true }))).status).toBe(200);
    as(u.parentA);
    expect((await (await voice.GET(new Request("http://t/api?pupilId=jamie"))).json()).entries).toHaveLength(1);
    as(u.parentB);
    expect((await voice.GET(new Request("http://t/api?pupilId=jamie"))).status).toBe(403);
  });
});

describe("approval queue (H5)", () => {
  it("puts flagged notes and family comments before ordinary records and only shows the own school", async () => {
    as(u.taA);
    await observations.POST(post({ pupilId: "jamie", body: "Plain note" }));
    await observations.POST(post({ pupilId: "jamie", body: "Mentioned a family matter", sensitive: true }));
    as(u.parentA);
    await comments.POST(post({ pupilId: "jamie", body: "Thank you" }));
    as(u.sencoA);
    const items = await queue();
    expect(items.map((i) => i.sensitive)).toEqual([true, true, false]);
    const plain = items.find((i) => !i.sensitive)!;
    expect((await approvals.POST(post({ kind: "observation", id: plain.id, decision: "APPROVE" }))).status).toBe(200);
    expect(db.observation.rows.find((o) => o.id === plain.id)?.approvalStatus).toBe("APPROVED");
    const flagged = items.find((i) => i.kind === "observation" && i.sensitive)!;
    await approvals.POST(post({ kind: "observation", id: flagged.id, decision: "APPROVE", checked: true }));
    expect(db.observation.rows.find((o) => o.id === flagged.id)).toMatchObject({ approvalStatus: "APPROVED", sensitiveReviewPassed: true });

    as(u.sencoB);
    expect(await queue()).toHaveLength(0);
    expect((await approvals.POST(post({ kind: "comment", id: items[0].id, decision: "APPROVE", checked: true }))).status).toBe(404);
    as(u.taA);
    expect((await approvals.GET()).status).toBe(403);
  });
});

describe("in-app alerts (L1, L2)", () => {
  it("alerts approvers with a link and no record content, respecting switched-off kinds", async () => {
    as(u.taA);
    await observations.POST(post({ pupilId: "jamie", body: "Secret detail about Jamie" }));
    const sent = db.notification.rows.filter((n) => n.userId === "sencoA");
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0])).not.toContain("Secret");
    expect(sent[0].link).toContain("/app/approvals");

    as(u.sencoA);
    await prefs.PUT(post({ approval: false, junk: "x" }, "PUT"));
    expect(db.notificationPreference.rows[0].json).not.toHaveProperty("junk");
    as(u.taA);
    await observations.POST(post({ pupilId: "jamie", body: "Another" }));
    expect(db.notification.rows.filter((n) => n.userId === "sencoA")).toHaveLength(1);
  });

  it("lists and marks only the person's own alerts as read", async () => {
    await notify(["sencoA", "taA", null], "review", "Something to do", "/app");
    as(u.taA);
    const mine = await (await notifications.GET()).json();
    expect(mine.unread).toBe(1);
    const sencoAlert = db.notification.rows.find((n) => n.userId === "sencoA")!;
    await notifications.POST(post({ ids: [sencoAlert.id, mine.notifications[0].id] }));
    expect(sencoAlert.readAt).toBeFalsy();
    expect((await (await notifications.GET()).json()).unread).toBe(0);
  });

  it("tells the assignee about yesterday's unrecorded sessions", async () => {
    Object.assign(db.provisionItem.rows[0], { assigneeUserId: "taA" });
    db.expectedSession.rows.length = 0;
    db.expectedSession.rows.push({ id: "g", pupilId: "jamie", provisionItemId: "provJamie", status: "NO_RECORD", endsAt: new Date(Date.now() - 3600_000) });
    expect(await notifyOverdue()).toBe(1);
    expect(db.notification.rows[0]).toMatchObject({ userId: "taA", kind: "overdue" });
  });
});

describe("delivery kept apart from progress (G3)", () => {
  it("counts delivery by responsibility and shows the latest approved rating per outcome", async () => {
    Object.assign(db.outcome.rows[0], { itemRef: "E-001" });
    db.deliveryRecord.rows.push(
      { id: "a", pupilId: "jamie", planVersionId: "planJamie", status: "DELIVERED", approvalStatus: "AUTO_PUBLISHED" },
      { id: "b", pupilId: "jamie", planVersionId: "planJamie", status: "MISSED", reason: "STAFF_ABSENT", approvalStatus: "SUBMITTED" }
    );
    db.outcomeRating.rows.push(
      { id: "r1", outcomeId: "outJamie", rating: "SOME_PROGRESS", status: "APPROVED", createdAt: new Date("2026-10-01") },
      { id: "r2", outcomeId: "outJamie", rating: "ACHIEVED", status: "SUBMITTED", createdAt: new Date("2026-11-01") }
    );
    const staff = await pupilSummary("jamie", "planJamie", false);
    expect(staff.delivery.delivered).toBe(1);
    expect(staff.delivery.notDelivered.SCHOOL).toBe(1);
    expect(staff.progress[0]).toMatchObject({ ref: "E-001", latest: "SOME_PROGRESS" });
    const family = await pupilSummary("jamie", "planJamie", true);
    expect(family.delivery.notDelivered.SCHOOL).toBe(0);
    expect(family.delivery.noRecord).toBeNull();
  });
});
