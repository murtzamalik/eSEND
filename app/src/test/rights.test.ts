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
const route = await import("@/app/api/pupils/[id]/rights/route");
const { compulsorySchoolAgeEnd } = await import("@/lib/rights");

let u: ReturnType<typeof seedTwoSchools>;
const post = (body: unknown) => route.POST(new Request("http://t/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "jamie" }) });

beforeEach(() => {
  u = seedTwoSchools(db);
  currentUser = null;
  db.parentPupilLink.rows.push({ id: "l3", pupilId: "jamie", parentUserId: "parentB", access: "FULL" });
});

describe("rights at the end of compulsory school age (A9)", () => {
  it("works out the last Friday in June of the school year the pupil turns 16", () => {
    expect(compulsorySchoolAgeEnd(new Date("2010-03-10")).toISOString().slice(0, 10)).toBe("2026-06-26");
    expect(compulsorySchoolAgeEnd(new Date("2010-10-01")).toISOString().slice(0, 10)).toBe("2027-06-25");
    expect(compulsorySchoolAgeEnd(new Date("2010-08-31")).toISOString().slice(0, 10)).toBe("2026-06-26");
  });

  it("refuses before the window, then hands rights to the young person and makes parents view-only", async () => {
    Object.assign(db.pupil.rows.find((p) => p.id === "jamie")!, { dateOfBirth: new Date("2015-01-01") });
    currentUser = u.sencoA;
    expect((await post({ holder: "YOUNG_PERSON", youngPersonEmail: "jamie@young.test" })).status).toBe(409);
    Object.assign(db.pupil.rows.find((p) => p.id === "jamie")!, { dateOfBirth: new Date("2010-03-10") });
    currentUser = u.taA;
    expect((await post({ holder: "YOUNG_PERSON", youngPersonEmail: "jamie@young.test" })).status).toBe(403);
    currentUser = u.sencoA;
    const res = await (await post({ holder: "YOUNG_PERSON", youngPersonEmail: "jamie@young.test" })).json();
    expect(res.invite.url).toMatch(/set-password/);
    const yp = db.user.rows.find((x) => x.email === "jamie@young.test")!;
    expect(yp.role).toBe("PUPIL");
    const links = db.parentPupilLink.rows.filter((l) => l.pupilId === "jamie");
    expect(links.find((l) => l.parentUserId === yp.id)).toMatchObject({ rightsHolder: true, access: "FULL" });
    expect(links.filter((l) => l.parentUserId !== yp.id).every((l) => l.access === "VIEW_ONLY")).toBe(true);
    expect(db.pupil.rows.find((p) => p.id === "jamie")?.rightsHolder).toBe("YOUNG_PERSON");
  });

  it("a representative needs the capacity decision recorded", async () => {
    Object.assign(db.pupil.rows.find((p) => p.id === "jamie")!, { dateOfBirth: new Date("2010-03-10") });
    currentUser = u.sencoA;
    expect((await post({ holder: "REPRESENTATIVE", representativeUserId: "parentA" })).status).toBe(400);
    expect((await post({ holder: "REPRESENTATIVE", representativeUserId: "parentA", capacityAssessedBy: "Dr Lee", capacityAssessedOn: "2026-05-01" })).status).toBe(200);
    expect(db.parentPupilLink.rows.find((l) => l.id === "l1")).toMatchObject({ rightsHolder: true, access: "FULL" });
    expect(db.parentPupilLink.rows.find((l) => l.id === "l3")?.access).toBe("VIEW_ONLY");
  });
});
