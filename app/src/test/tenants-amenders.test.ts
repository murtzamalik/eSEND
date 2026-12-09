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

const orgs = await import("@/app/api/admin/organisations/route");
const amenders = await import("@/app/api/la/amenders/route");
const amend = await import("@/app/api/plans/amend/route");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const req = (body: unknown, method = "POST") => new Request("http://t/api", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.ehcpVersion.rows[0].status = "CURRENT";
});

describe("creating tenants (A1)", () => {
  it("creates a school under its LA with an invited first administrator, never an LA role", async () => {
    as(u.sysadmin);
    expect((await orgs.POST(req({ type: "SCHOOL", name: "New Primary", admin: { name: "H", email: "h@new.test", role: "HEADTEACHER" } }))).status).toBe(400);
    expect((await orgs.POST(req({ type: "SCHOOL", name: "New Primary", laId: "la1", admin: { name: "H", email: "h@new.test", role: "LA_ADMIN" } }))).status).toBe(400);
    const res = await orgs.POST(req({ type: "SCHOOL", name: "New Primary", laId: "la1", admin: { name: "Head New", email: "H@new.test", role: "HEADTEACHER" } }));
    expect(res.status).toBe(200);
    const { organisation, inviteUrl } = await res.json();
    expect(organisation).toMatchObject({ type: "SCHOOL", laId: "la1" });
    expect(inviteUrl).toMatch(/set-password/);
    expect(db.user.rows.find((x) => x.email === "h@new.test")).toMatchObject({ role: "HEADTEACHER", organisationId: organisation.id, passwordSetRequired: true });
    expect((await orgs.POST(req({ type: "SCHOOL", name: "Again", laId: "la1", admin: { name: "X", email: "h@new.test", role: "SENCO" } }))).status).toBe(409);
    as(u.sencoA);
    expect((await orgs.GET()).status).toBe(403);
  });
});

describe("amend permission (J6)", () => {
  it("an LA admin can withdraw and restore one officer's right to amend, in their own LA only", async () => {
    const change = { pupilId: "jamie", reason: "x", effectiveDate: "2027-01-01", changes: [{ target: "provision", op: "change", itemRef: "F-001", field: "frequency", newValue: "weekly" }] };
    as(u.la2);
    expect((await amenders.GET()).status).toBe(403);
    as(u.laAdmin1);
    expect((await amenders.PUT(req({ userId: "la2user", allowed: false }, "PUT"))).status).toBe(404);
    expect((await amenders.PUT(req({ userId: "la1user", allowed: false }, "PUT"))).status).toBe(200);
    as(u.la1);
    expect((await amend.POST(req(change))).status).toBe(403);
    as(u.laAdmin1);
    await amenders.PUT(req({ userId: "la1user", allowed: true }, "PUT"));
    as(u.la1);
    expect((await amend.POST(req(change))).status).toBe(200);
    expect((await amenders.GET()).status).toBe(403);
  });
});
