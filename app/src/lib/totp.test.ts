import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotp,
  isValidTotpSecret,
  otpauthUri,
  timeStep,
  totp,
  verifyTotp,
} from "./totp";

// RFC 6238 Appendix B, SHA-1 seed "12345678901234567890" (last 6 of the 8-digit vectors).
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("base32 round-trips", () => {
    const buf = Buffer.from("hello world, eSEND");
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("matches RFC 6238 test vectors", () => {
    expect(totp(RFC_SECRET, 59_000)).toBe("287082");
    expect(totp(RFC_SECRET, 1_111_111_109_000)).toBe("081804");
    expect(totp(RFC_SECRET, 1_234_567_890_000)).toBe("005924");
    expect(totp(RFC_SECRET, 2_000_000_000_000)).toBe("279037");
  });

  it("accepts the current code and one step of drift, rejects further drift", () => {
    const now = 1_700_000_000_000;
    const step = timeStep(now);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), { nowMs: now })).toBe(step);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), { nowMs: now })).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 1), { nowMs: now })).toBe(step + 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 3), { nowMs: now })).toBeNull();
  });

  it("never accepts the old universal code or malformed input", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const real = totp(secret, now);
    for (const bad of ["000000", "", "12345", "abcdef", "1234567"]) {
      if (bad === real) continue;
      expect(verifyTotp(secret, bad, { nowMs: now })).toBeNull();
    }
  });

  it("blocks replay of an already-used step", () => {
    const now = 1_700_000_000_000;
    const step = timeStep(now);
    const code = hotp(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now, afterStep: step })).toBeNull();
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now, afterStep: step - 1 })).toBe(step);
  });

  it("generates 160-bit secrets and a standard otpauth URI", () => {
    const s = generateTotpSecret();
    expect(base32Decode(s)).toHaveLength(20);
    expect(isValidTotpSecret(s)).toBe(true);
    expect(isValidTotpSecret("totp-dev-000000")).toBe(false);
    const uri = otpauthUri(s, "senco@school.test");
    expect(uri.startsWith("otpauth://totp/eSEND%3Asenco%40school.test?")).toBe(true);
    expect(uri).toContain(`secret=${s}`);
  });
});
