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

  it("never lets a password alone set up MFA: an unenrolled account is sent to its link", async () => {
    const u = addUser({ mfaSecret: "totp-dev-000000" }); // legacy placeholder counts as not enrolled
    const r1 = await login("senco@school.test", PASSWORD);
    expect(r1.error).toBe("MFA_NOT_SET_UP");
    expect("enrollment" in r1).toBe(false);
    expect(u.mfaPendingSecret).toBeNull();
    // A code does not help either: there is no secret to check it against.
    const r2 = await login("senco@school.test", PASSWORD, { mfaCode: "123456" });
    expect(r2.error).toBe("MFA_NOT_SET_UP");
    expect(u.mfaSecret).toBe("totp-dev-000000");
    expect(db.session.rows).toHaveLength(0);
  });

  it("does not say MFA is missing to someone without the password", async () => {
    addUser();
    const r = await login("senco@school.test", "wrong password");
    expect(r.error).toBe("INVALID_CREDENTIALS");
  });

  it("locks the account after repeated failures", async () => {
    const secret = generateTotpSecret();
    addUser({ mfaSecret: secret });
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await login("senco@school.test", "wrong password");
    }
    // Locked: even the right password and code are refused, with the same answer as a wrong password.
    const r = await login("senco@school.test", PASSWORD, { mfaCode: hotp(secret, timeStep()) });
    expect(r.error).toBe("INVALID_CREDENTIALS");
    expect(db.session.rows).toHaveLength(0);
  });

  it("refuses invited accounts that have not set a password, even with that account's hash matching", async () => {
    addUser({ role: "PARENT", mfaEnabled: false, passwordSetRequired: true });
    const r = await login("senco@school.test", PASSWORD);
    expect(r.error).toBe("INVALID_CREDENTIALS");
    expect(db.session.rows).toHaveLength(0);
  });
});

describe("login answers do not show whether an account exists (finding 5)", () => {
  it("unknown, locked, not-yet-activated and wrong-password all get the same answer", async () => {
    const answers: unknown[] = [];
    answers.push(await login("nobody@school.test", PASSWORD));
    addUser({ email: "wrong@school.test", mfaSecret: generateTotpSecret() });
    answers.push(await login("wrong@school.test", "wrong password"));
    addUser({ email: "locked@school.test", mfaSecret: generateTotpSecret(), lockedUntil: new Date(Date.now() + 60_000) });
    answers.push(await login("locked@school.test", "wrong password"));
    answers.push(await login("locked@school.test", PASSWORD));
    addUser({ email: "invited@school.test", passwordSetRequired: true });
    answers.push(await login("invited@school.test", PASSWORD));
    for (const a of answers) expect(a).toEqual({ error: "INVALID_CREDENTIALS" });
  });

  it("an unknown email still costs a password check, so it is not quicker to answer", async () => {
    const spy = vi.spyOn(bcrypt, "compare");
    await login("nobody@school.test", PASSWORD);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
