import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { strToU8, zipSync } from "fflate";
import { documentBlocks, extractPlanFromFile, identityFlags, parseUkDate, PlanFileError } from "./ehcp-extract";
import { makePdf } from "@/test/make-pdf";

const docsDir = path.resolve(__dirname, "../../../docs");
const example = readFileSync(path.join(docsDir, "EHCP_Example.docx"));
const blank = readFileSync(path.join(docsDir, "Education, Health and Care Plan – blank template.docx"));

describe("EHCP extraction from the sample Word plan", () => {
  it("reads plan details", async () => {
    const plan = await extractPlanFromFile("EHCP_Example.docx", example);
    expect(plan.format).toBe("docx");
    expect(plan.childName).toMatch(/Jamie Smith/);
    expect(parseUkDate(plan.dateOfBirth)).toBe("2017-04-03");
    expect(plan.localAuthority).toMatch(/Anytown Council/);
    expect(plan.ehcpReference).toBe("SAMPLE-EHCP-0001");
    expect(parseUkDate(plan.planStartDate)).toBe("2025-09-01");
  });

  it("finds all statutory sections, outcomes and the F/G provision tables", async () => {
    const plan = await extractPlanFromFile("EHCP_Example.docx", example);
    for (const s of ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"]) {
      expect(plan.sections?.[s], `section ${s}`).toBeTruthy();
    }
    expect(plan.outcomes).toHaveLength(4);
    expect(plan.outcomes[0].wording).toMatch(/90% word accuracy/);
    expect(plan.outcomes[0].measureMethod).toMatch(/standardised reading/);

    const f = plan.provisions.filter((p) => p.section === "F");
    const g = plan.provisions.filter((p) => p.section === "G");
    expect(f).toHaveLength(7);
    expect(g).toHaveLength(2);
    expect(f[0]).toMatchObject({ itemRef: "F-001", frequencyText: expect.stringMatching(/4 x 30 minutes/) });
    expect(f[0].providedByText).toMatch(/Trained teaching assistant/);
    expect(g[0].providedByText).toMatch(/NHS Speech and Language/);
    // H1/H2 say "none", so no social care provision is invented.
    expect(plan.provisions.some((p) => p.section === "H")).toBe(false);
    expect(plan.confidence).toBe("high");
  });

  it("flags unquantified provision", async () => {
    const plan = await extractPlanFromFile("EHCP_Example.docx", example);
    expect(plan.flags.some((f) => /F-003: frequency is not quantified/.test(f))).toBe(true);
    expect(plan.flags.at(-1)).toMatch(/verified beside the original/);
  });

  it("the blank template yields no invented provision and a low-confidence warning", async () => {
    const plan = await extractPlanFromFile("blank.docx", blank);
    expect(plan.provisions).toHaveLength(0);
    expect(plan.outcomes).toHaveLength(0);
    expect(plan.confidence).toBe("low");
    expect(plan.flags.some((f) => /No Section F provision/.test(f))).toBe(true);
  });
});

describe("EHCP extraction from PDF and text", () => {
  const lines = [
    "Child's name: Alex Brown",
    "Date of birth: 12/01/2016",
    "Local authority: Northshire",
    "Section A: Views, Interests and Aspirations",
    "Alex likes trains.",
    "Section B: Special Educational Needs",
    "Dyslexia.",
    "Section E: Outcomes Sought",
    "Alex will read 50 high-frequency words.",
    "Termly reading check",
    "Section F: Special Educational Provision",
    "This provision is legally binding.",
    "Provision Frequency / duration Provided by",
    "Daily precision teaching of sight words",
    "5 x 10 minutes per week",
    "Teaching assistant",
    "Section I: Placement",
    "Northshire Primary",
  ];

  it("groups PDF lines into items and marks them for checking", async () => {
    const plan = await extractPlanFromFile("plan.pdf", makePdf(lines));
    expect(plan.format).toBe("pdf");
    expect(plan.childName).toBe("Alex Brown");
    expect(plan.provisions).toEqual([
      {
        section: "F",
        itemRef: "F-001",
        wording: "Daily precision teaching of sight words",
        frequencyText: "5 x 10 minutes per week",
        providedByText: "Teaching assistant",
      },
    ]);
    expect(plan.outcomes[0]).toMatchObject({ wording: "Alex will read 50 high-frequency words.", measureMethod: "Termly reading check" });
    expect(plan.confidence).toBe("medium");
    expect(plan.flags.some((f) => /could not be read as tables/.test(f))).toBe(true);
  });

  it("reads plain text the same way", async () => {
    const plan = await extractPlanFromFile("plan.txt", Buffer.from(lines.join("\n")));
    expect(plan.provisions).toHaveLength(1);
    expect(parseUkDate(plan.dateOfBirth)).toBe("2016-01-12");
  });

  it("checks the plan belongs to the pupil it is attached to", async () => {
    const plan = await extractPlanFromFile("plan.txt", Buffer.from(lines.join("\n")));
    expect(identityFlags(plan, { legalName: "Alex Brown", dateOfBirth: new Date("2016-01-12T00:00:00Z") })).toEqual([]);
    const flags = identityFlags(plan, { legalName: "Jamie Smith", dateOfBirth: new Date("2017-04-03T00:00:00Z") });
    expect(flags).toHaveLength(2);
  });
});

describe("file checks", () => {
  it("rejects unsupported types and disguised files", async () => {
    await expect(documentBlocks("plan.doc", Buffer.from("x"))).rejects.toMatchObject({ code: "UNSUPPORTED_FILE" });
    await expect(documentBlocks("plan.pdf", Buffer.from("not a pdf"))).rejects.toMatchObject({ code: "PARSE_FAILED" });
    await expect(documentBlocks("plan.docx", Buffer.from("not a zip"))).rejects.toBeInstanceOf(PlanFileError);
    const zipWithoutDoc = Buffer.from(zipSync({ "a.txt": strToU8("hi") }));
    await expect(documentBlocks("plan.docx", zipWithoutDoc)).rejects.toMatchObject({ code: "PARSE_FAILED" });
  });
});
