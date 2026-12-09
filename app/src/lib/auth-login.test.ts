import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { createFakePrisma } from "@/test/fake-prisma";
import { generateTotpSecret, hotp, timeStep, totp } from "./totp";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));

const { login, MAX_FAILED_LOGINS } = await import("./auth");

const PASSWORD = "correct horse battery staple";
const hash = bcrypt.hashSync(PASSWORD, 4);

function addUser(over: Record<string, unknown> = {}) {
  const u = {
    id: `u_${Math.random().toString(36).slice(2)}`,
    email: "senco@school.test",
    name: "Sam",
    role: "SENCO",
    organisationId: "school_a",
    identityPool: "professional",
    passwordHash: hash,
    passwordSetRequired: false,
    mfaEnabled: true,
    mfaSecret: null,
    mfaPendingSecret: null,
    mfaLastUsedStep: null,
    failedLoginCount: 0,
    lockedUntil: null,
    accessRevokedAt: null,
    accessExpiresAt: null,
    ...over,
  };
  db.user.rows.push(u);
  return u;
}

beforeEach(() => db.reset());

describe("login with MFA", () => {
  it("rejects the old universal code 000000", async () => {
    const secret = generateTotpSecret();
    addUser({ mfaSecret: secret });
    const code = totp(secret) === "000000" ? "111111" : "000000";
    const r = await login("senco@school.test", PASSWORD, { mfaCode: code });
    expect(r.error).toBe("MFA_INVALID");
    expect(db.session.rows).toHaveLength(0);
  });

  it("accepts a valid TOTP code once, then refuses to replay it", async () => {
    const secret = generateTotpSecret();
    addUser({ mfaSecret: secret });
    const code = totp(secret);
    const first = await login("senco@school.test", PASSWORD, { mfaCode: code });
    expect(first.error).toBeUndefined();
    expect(db.session.rows).toHaveLength(1);
    const replay = await login("senco@school.test", PASSWORD, { mfaCode: code });
    expect(replay.error).toBe("MFA_INVALID");
  });

  it("asks for a code when none is given, without counting a failure", async () => {
    const u = addUser({ mfaSecret: generateTotpSecret() });
    const r = await login("senco@school.test", PASSWORD);
    expect(r.error).toBe("MFA_REQUIRED");
    expect(u.failedLoginCount).toBe(0);
  });

  it("enrols a user with no secret: issues a pending secret, promotes it on a valid code", async () => {
    const u = addUser({ mfaSecret: "totp-dev-000000" }); // legacy placeholder counts as not enrolled
    const r1 = await login("senco@school.test", PASSWORD);
    expect(r1.error).toBe("MFA_ENROLL_REQUIRED");
    const secret = "enrollment" in r1 ? r1.enrollment.secret : "";
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(u.mfaSecret).toBe("totp-dev-000000");

    const bad = await login("senco@school.test", PASSWORD, { mfaCode: "000000" === totp(secret) ? "111111" : "000000" });
    expect(bad.error).toBe("MFA_ENROLL_REQUIRED");
    expect("codeRejected" in bad && bad.codeRejected).toBe(true);

    const ok = await login("senco@school.test", PASSWORD, { mfaCode: totp(secret) });
    expect(ok.error).toBeUndefined();
    expect(u.mfaSecret).toBe(secret);
    expect(u.mfaPendingSecret).toBeNull();
  });

  it("never reveals the enrolment secret without the right password", async () => {
    addUser();
    const r = await login("senco@school.test", "wrong password");
    expect(r.error).toBe("INVALID_CREDENTIALS");
    expect("enrollment" in r).toBe(false);
  });

  it("locks the account after repeated failures", async () => {
    const secret = generateTotpSecret();
    addUser({ mfaSecret: secret });
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await login("senco@school.test", "wrong password");
    }
    const r = await login("senco@school.test", PASSWORD, { mfaCode: hotp(secret, timeStep()) });
    expect(r.error).toBe("ACCOUNT_LOCKED");
  });

  it("refuses invited accounts that have not set a password", async () => {
    addUser({ role: "PARENT", mfaEnabled: false, passwordSetRequired: true });
    const r = await login("senco@school.test", PASSWORD);
    expect(r.error).toBe("PASSWORD_NOT_SET");
  });
});
