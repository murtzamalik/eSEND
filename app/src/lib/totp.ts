import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * RFC 6238 TOTP (SHA-1, 6 digits, 30 s step) — the profile every common
 * authenticator app (Microsoft/Google Authenticator, Authy, 1Password) uses.
 */
const STEP_SECONDS = 30;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error("INVALID_BASE32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** True for a plausible base32 TOTP secret (at least 80 bits). Legacy placeholders fail this. */
export function isValidTotpSecret(s: string | null | undefined): s is string {
  return typeof s === "string" && /^[A-Z2-7]{16,}$/.test(s);
}

/** 160-bit random secret, base32 encoded. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function timeStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

export function hotp(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, "0");
}

export function totp(secretBase32: string, nowMs = Date.now()): string {
  return hotp(secretBase32, timeStep(nowMs));
}

/**
 * Checks a code against the current step and ±`window` steps of clock drift.
 * Returns the matched step (store it to block replay) or null.
 * Steps at or before `afterStep` are rejected, so each code works once.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  opts: { nowMs?: number; window?: number; afterStep?: number | null } = {}
): number | null {
  const normalized = (code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const current = timeStep(opts.nowMs ?? Date.now());
  const window = opts.window ?? 1;
  const given = Buffer.from(normalized);
  let matched: number | null = null;
  for (let s = current - window; s <= current + window; s++) {
    const expected = Buffer.from(hotp(secretBase32, s));
    // Compare every candidate so timing does not reveal which step matched.
    if (timingSafeEqual(expected, given) && matched === null) matched = s;
  }
  if (matched === null) return null;
  if (opts.afterStep != null && matched <= opts.afterStep) return null;
  return matched;
}

export function otpauthUri(secretBase32: string, accountEmail: string, issuer = "eSEND") {
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
