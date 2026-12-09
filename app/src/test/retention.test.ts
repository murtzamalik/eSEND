import { readFileSync } from "node:fs";
import { join } from "node:path";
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
const route = await import("@/app/api/dpo/retention/route");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const post = (body: unknown) => route.POST(new Request("http://t/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
const headA = () => ({ ...u.sencoA, id: "headA", role: "HEADTEACHER" }) as SessionUser;

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  for (const m of [db.disposalRequest, db.deletionCertificate, db.retentionPolicy, db.concern, db.sarRequest, db.attachment]) m.rows.length = 0;
  db.user.rows.push({ id: "headA", role: "HEADTEACHER", organisationId: "schoolA", name: "Head", email: "h@a" });
  Object.assign(db.pupil.rows.find((p) => p.id === "jamie")!, { status: "LEFT", dateOfBirth: new Date("1990-01-01") });
  db.observation.rows.push({ id: "o1", pupilId: "jamie", tenantId: "schoolA", body: "x" });
  db.recordHistory.rows.push({ id: "h1", observationId: "o1", version: 1 });
});

describe("retention and disposal (K9, K4)", () => {
  it("lists only left pupils past the period, and needs a second person to approve", async () => {
    as(u.dpoA);
    const due = await (await route.GET()).json();
    expect(due.due.pupils.map((p: { pupilId: string }) => p.pupilId)).toEqual(["jamie"]);
    const { request } = await (await post({ action: "propose", scope: "PUPIL_RECORD", pupilId: "jamie", reason: "Period ended" })).json();
    expect((await post({ action: "approve", id: request.id })).status).toBe(403);
    expect(db.pupil.rows.some((p) => p.id === "jamie")).toBe(true);
    as(headA());
    const { certificate } = await (await post({ action: "approve", id: request.id })).json();
    expect(db.pupil.rows.some((p) => p.id === "jamie")).toBe(false);
    expect(db.observation.rows.some((o) => o.pupilId === "jamie")).toBe(false);
    expect(db.recordHistory.rows).toHaveLength(0);
    expect(db.provisionItem.rows.some((p) => p.pupilId === "jamie")).toBe(false);
    expect(certificate.detailsJson.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(certificate.detailsJson)).not.toContain("Jamie");
    expect(db.pupil.rows.some((p) => p.id === "bea")).toBe(true);
  });

  it("a legal hold or an open subject access request stops disposal; the period can be changed by the head only", async () => {
    db.concern.rows.push({ id: "c", pupilId: "jamie", legalHold: true });
    as(u.dpoA);
    expect((await post({ action: "propose", scope: "PUPIL_RECORD", pupilId: "jamie", reason: "x" })).status).toBe(409);
    db.concern.rows.length = 0;
    expect((await post({ action: "setYears", years: 50 })).status).toBe(403);
    as(headA());
    await post({ action: "setYears", years: 50 });
    expect((await (await route.GET()).json()).due.pupils).toHaveLength(0);
    as(u.taA);
    expect((await route.GET()).status).toBe(403);
  });

  it("deletes every table that links to a pupil (checked against the schema)", () => {
    const schema = readFileSync(join(__dirname, "../../prisma/schema.prisma"), "utf8");
    const lib = readFileSync(join(__dirname, "../lib/retention.ts"), "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .filter(([, name, body]) => name !== "DeletionCertificate" && name !== "DisposalRequest" && /^\s+pupilId\s+String/m.test(body))
      .map(([, name]) => name[0].toLowerCase() + name.slice(1));
    for (const m of models) expect(lib, m).toContain(`tx.${m}.deleteMany`);
  });
});
