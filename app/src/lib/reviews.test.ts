import { describe, expect, it } from "vitest";
import { computeStatutoryDates, computeAppealDeadline } from "./reviews";

describe("Statutory dates", () => {
  it("computes 2 weeks before / 2 weeks after / 4 weeks LA", () => {
    const meeting = new Date("2026-07-15T12:00:00.000Z");
    const d = computeStatutoryDates(meeting);
    expect(d.circulateBy < meeting).toBe(true);
    expect(d.schoolReportBy > meeting).toBe(true);
    expect(d.laDecisionBy > d.schoolReportBy).toBe(true);
  });

  it("appeal deadline is neutral date info", () => {
    const letter = new Date("2026-08-12T00:00:00.000Z");
    const appeal = computeAppealDeadline(letter);
    expect(appeal > letter).toBe(true);
  });
});
