import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import { createFakePrisma } from "./fake-prisma";
import { seedTwoSchools } from "./tenant-fixture";

process.env.STORAGE_LOCAL_PATH = mkdtempSync(join(tmpdir(), "esend-store-"));
const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));
let currentUser: SessionUser | null = null;
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getSessionUser: vi.fn(async () => currentUser) };
});

const attachments = await import("@/app/api/attachments/route");
const download = await import("@/app/api/attachments/[id]/route");
const consent = await import("@/app/api/pupils/[id]/consent/route");
const { safeFilename, scanUpload, sniffType } = await import("@/lib/storage");

let u: ReturnType<typeof seedTwoSchools>;
const as = (user: SessionUser) => (currentUser = user);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const PDF = Buffer.from("%PDF-1.4\nhello");
const EICAR = String.raw`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`;
function upload(fields: Record<string, string>, bytes: Buffer, name = "f.bin") {
  const fd = new FormData();
  fd.append("file", new File([new Uint8Array(bytes)], name));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return attachments.POST(new Request("http://t/api", { method: "POST", body: fd }));
}
const p = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (body: unknown) => new Request("http://t/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  for (const m of [db.attachment, db.consentRecord]) m.rows.length = 0;
  db.reviewContribution.rows.length = 0;
  db.reviewContribution.rows.push({ id: "rc1", reviewPackId: "packJamie", status: "OUTSTANDING", contributorUserId: "parentA" });
  Object.assign(db.reviewPack.rows.find((x) => x.id === "packJamie")!, { status: "OPEN" });
});

describe("storage and scanning (Q4-ready)", () => {
  it("cleans filenames, checks real file types, and refuses unscanned files in production", async () => {
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename("my report (final).pdf")).toBe("my_report_final_.pdf");
    expect([sniffType(PDF), sniffType(PNG), sniffType(Buffer.from([0, 1, 2]))]).toEqual(["pdf", "png", null]);
    expect((await scanUpload(Buffer.from(EICAR), {} as NodeJS.ProcessEnv)).clean).toBe(false);
    expect((await scanUpload(PDF, { NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).clean).toBe(false);
  });
});

describe("family review uploads (H2)", () => {
  it("the invited parent attaches a file; others cannot; viruses and wrong types are refused", async () => {
    as(u.parentB);
    expect((await upload({ kind: "REVIEW_CONTRIBUTION", contributionId: "rc1" }, PDF)).status).toBe(404);
    as(u.parentA);
    expect((await upload({ kind: "REVIEW_CONTRIBUTION", contributionId: "rc1" }, Buffer.from(`%PDF-1.4 ${EICAR}`))).status).toBe(422);
    expect((await upload({ kind: "REVIEW_CONTRIBUTION", contributionId: "rc1" }, Buffer.from([0, 1, 2, 3]))).status).toBe(415);
    const res = await upload({ kind: "REVIEW_CONTRIBUTION", contributionId: "rc1" }, PDF, "../views.pdf");
    expect(res.status).toBe(200);
    const { attachment } = await res.json();
    expect(db.attachment.rows[0].storageKey).not.toContain("..");
    const dl = await download.GET(new Request("http://t/api"), p(attachment.id));
    expect(dl.status).toBe(200);
    expect(Buffer.from(await dl.arrayBuffer()).toString()).toBe(PDF.toString());
    as(u.sencoB);
    expect((await download.GET(new Request("http://t/api"), p(attachment.id))).status).toBe(403);
    Object.assign(db.reviewPack.rows.find((x) => x.id === "packJamie")!, { status: "FROZEN" });
    as(u.parentA);
    expect((await upload({ kind: "REVIEW_CONTRIBUTION", contributionId: "rc1" }, PDF)).status).toBe(409);
  });
});

describe("media under consent (K7)", () => {
  it("photos need consent, and withdrawing consent hides them at once", async () => {
    as(u.sencoA);
    expect((await upload({ kind: "MEDIA", pupilId: "jamie" }, PNG, "p.png")).status).toBe(403);
    as(u.parentA);
    expect((await consent.POST(json({ purpose: "MEDIA_RECORD", granted: true }), p("jamie"))).status).toBe(200);
    as(u.sencoA);
    expect((await upload({ kind: "MEDIA", pupilId: "jamie" }, PDF)).status).toBe(415);
    const { attachment } = await (await upload({ kind: "MEDIA", pupilId: "jamie", caption: "Painting" }, PNG, "p.png")).json();
    expect((await download.GET(new Request("http://t/api"), p(attachment.id))).status).toBe(200);
    as(u.parentA);
    const w = await (await consent.POST(json({ purpose: "MEDIA_RECORD", granted: false }), p("jamie"))).json();
    expect(w.mediaHidden).toBe(1);
    expect((await download.GET(new Request("http://t/api"), p(attachment.id))).status).toBe(404);
    as(u.taA);
    expect((await consent.POST(json({ purpose: "MEDIA_RECORD", granted: true }), p("jamie"))).status).toBe(403);
  });
});
