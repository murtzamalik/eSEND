import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { createFakePrisma } from "./fake-prisma";
import { seedTwoSchools } from "./tenant-fixture";
import { sha256 } from "@/lib/crypto";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));
let currentUser: SessionUser | null = null;
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getSessionUser: vi.fn(async () => currentUser) }));
let stored = Buffer.from("original plan bytes");
vi.mock("@/lib/storage", () => ({ readStored: vi.fn(async () => stored) }));

const route = await import("@/app/api/plans/[id]/original/route");
const params = (id: string) => ({ params: Promise.resolve({ id }) });

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
  stored = Buffer.from("original plan bytes");
  Object.assign(db.ehcpVersion.rows[0], { originalFileKey: "schoolA/jamie/1-plan.pdf", checksumSha256: sha256(stored) });
});

describe("original plan download", () => {
  it("returns the unchanged file to the home school", async () => {
    currentUser = u.sencoA;
    const res = await route.GET(new Request("http://t"), params("planJamie"));
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("original plan bytes");
    expect(res.headers.get("content-type")).toBe("application/pdf");
  });

  it("refuses a tampered file and logs it", async () => {
    currentUser = u.sencoA;
    stored = Buffer.from("altered");
    const res = await route.GET(new Request("http://t"), params("planJamie"));
    expect(res.status).toBe(409);
    expect(db.auditEvent.rows.some((e) => e.action === "PLAN_INTEGRITY_FAILURE")).toBe(true);
  });

  it("other schools and parents of a draft plan are refused", async () => {
    currentUser = u.sencoB;
    expect((await route.GET(new Request("http://t"), params("planJamie"))).status).toBe(403);
    currentUser = u.parentA; // plan is still awaiting activation
    expect((await route.GET(new Request("http://t"), params("planJamie"))).status).toBe(403);
    db.ehcpVersion.rows[0].status = "CURRENT";
    expect((await route.GET(new Request("http://t"), params("planJamie"))).status).toBe(200);
  });
});
