import { unzipSync, strFromU8 } from "fflate";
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
const route = await import("@/app/api/reviews/[id]/export/route");
let u: ReturnType<typeof seedTwoSchools>;
const get = (format: string) => route.GET(new Request(`http://t/api?format=${format}`), { params: Promise.resolve({ id: "packJamie" }) });

const snapshot = {
  pupil: { name: "Jamie <Test>", yearGroup: "Year 4" },
  meetingDate: "2027-02-01",
  frozenAt: "2027-01-15",
  provision: [{ ref: "F-001", wording: "Speech therapy", frequency: "weekly", delivered: 10, notDelivered: 2, reasons: ["Pupil absent"] }],
  outcomes: [{ ref: "E-001", wording: "Read aloud", baseline: "Level 1", target: "Level 3", latestRating: "ON_TRACK" }],
  contributions: [{ from: "Parent", kind: "PARENT", receivedAt: "2027-01-10", body: "Going well" }],
  outstanding: ["Speech and language service"],
};

beforeEach(() => {
  u = seedTwoSchools(db);
  Object.assign(db.reviewPack.rows.find((x) => x.id === "packJamie")!, { status: "FROZEN", snapshotJson: snapshot });
});

describe("review pack export (I5)", () => {
  it("produces a Word file with real headings and repeating table headers", async () => {
    currentUser = u.sencoA;
    const res = await get("docx");
    expect(res.headers.get("content-type")).toContain("wordprocessingml");
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const doc = strFromU8(files["word/document.xml"]);
    expect(doc).toContain('w:val="Heading1"');
    expect(doc).toContain("<w:tblHeader/>");
    expect(doc).toContain("Jamie &lt;Test&gt;");
    expect(strFromU8(files["word/styles.xml"])).toContain('w:val="en-GB"');
  });

  it("produces an accessible page, only for a circulated pack, and not for families", async () => {
    currentUser = u.la1;
    const html = await (await get("html")).text();
    expect(html).toContain('<html lang="en-GB">');
    expect(html).toContain('<th scope="col">Ref</th>');
    expect(html).not.toContain("<Test>");
    currentUser = u.parentA;
    expect((await get("html")).status).toBe(403);
    currentUser = u.sencoB;
    expect((await get("html")).status).toBe(403);
    Object.assign(db.reviewPack.rows.find((x) => x.id === "packJamie")!, { status: "OPEN" });
    currentUser = u.sencoA;
    expect((await get("html")).status).toBe(409);
  });
});
