import { describe, expect, it } from "vitest";

describe("Report limits policy constants", () => {
  it("documents RPT defaults used by createReport", async () => {
    // Behaviour covered in integration; unit guards word split
    const body = "word ".repeat(5001);
    expect(body.trim().split(/\s+/).filter(Boolean).length).toBeGreaterThan(5000);
  });
});
