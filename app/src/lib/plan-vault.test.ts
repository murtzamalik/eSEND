import { describe, expect, it } from "vitest";
import { extractFromText, verifyChecksum } from "./plan-vault";
import { createHash } from "crypto";

describe("Plan vault extraction", () => {
  it("flags as-needed wording and requires verify", () => {
    const extracted = extractFromText("F-003 quiet space as needed");
    expect(extracted.flags.some((f) => /as needed|verify/i.test(f))).toBe(true);
    expect(extracted.provisions.length).toBeGreaterThan(0);
  });

  it("checksum verification", () => {
    const bytes = Buffer.from("official plan bytes");
    const hex = createHash("sha256").update(bytes).digest("hex");
    expect(verifyChecksum(bytes, hex).ok).toBe(true);
    expect(verifyChecksum(bytes, "deadbeef").ok).toBe(false);
  });
});
