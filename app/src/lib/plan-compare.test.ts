import { describe, expect, it } from "vitest";
import { compareProvisions } from "./plan-compare";

describe("compareProvisions", () => {
  it("reports added, removed and changed items with the changed fields", () => {
    const a = [
      { itemRef: "F-001", section: "F", wording: "Phonics", frequencyText: "4 x 30 min", providedByText: "TA" },
      { itemRef: "F-002", section: "F", wording: "Timetable", frequencyText: "Daily", providedByText: "Teacher" },
    ];
    const b = [
      { itemRef: "F-001", section: "F", wording: "Phonics", frequencyText: "5 x 30 min", providedByText: "TA" },
      { itemRef: "F-003", section: "F", wording: "Quiet space", frequencyText: "As needed", providedByText: "All" },
    ];
    const c = compareProvisions(a, b);
    expect(c.map((x) => [x.itemRef, x.kind])).toEqual([
      ["F-001", "changed"],
      ["F-002", "removed"],
      ["F-003", "added"],
    ]);
    expect(c[0].kind === "changed" && c[0].fields).toEqual(["frequencyText"]);
  });

  it("ignores whitespace-only differences", () => {
    const p = { itemRef: "F-001", section: "F", wording: "Phonics  intervention", frequencyText: "x" };
    expect(compareProvisions([p], [{ ...p, wording: "Phonics intervention" }])).toEqual([]);
  });
});
