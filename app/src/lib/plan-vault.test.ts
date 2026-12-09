import { describe, expect, it } from "vitest";
import { extractFromText, verifyChecksum } from "./plan-vault";
import { createHash } from "crypto";

describe("Plan vault extraction", () => {
  it("never invents provision when the text has no Section F", () => {
    const extracted = extractFromText("F-003 quiet space as needed");
    expect(extracted.provisions).toHaveLength(0);
    expect(extracted.confidence).toBe("low");
    expect(extracted.flags.some((f) => /verified beside the original/i.test(f))).toBe(true);
  });

  it("flags as-needed wording in Section F", () => {
    const extracted = extractFromText(
      [
        "Section F: Special Educational Provision",
        "Quiet low-stimulation space with sensory pass",
        "As needed",
        "All school staff",
      ].join("\n")
    );
    expect(extracted.provisions[0]).toMatchObject({ itemRef: "F-001", frequencyText: "As needed" });
    expect(extracted.flags.some((f) => /F-001: frequency is not quantified/.test(f))).toBe(true);
  });

  it("checksum verification", () => {
    const bytes = Buffer.from("official plan bytes");
    const hex = createHash("sha256").update(bytes).digest("hex");
    expect(verifyChecksum(bytes, hex).ok).toBe(true);
    expect(verifyChecksum(bytes, "deadbeef").ok).toBe(false);
  });
});
