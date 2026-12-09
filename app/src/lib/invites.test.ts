import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { createFakePrisma } from "@/test/fake-prisma";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));

const { linkParentsByEmail } = await import("./pupils");
const { consumePasswordSetToken, createPasswordSetToken, describePasswordSetToken, unusablePasswordHash } = await import("./invites");
const { totp, generateTotpSecret } = await import("./totp");
const { login } = await import("./auth");

beforeEach(() => db.reset());

function tokenFrom(url: string) {
  return new URL(url).searchParams.get("token")!;
}

describe("parent invites", () => {
  it("new parents get no known password and a single-use invite link", async () => {
    const { linked, invites } = await linkParentsByEmail({
      pupilId: "p1",
      tenantId: "school_a",
      parentEmails: ["New.Parent@Example.com"],
      actorId: "senco",
      actorRole: "SENCO",
    });
    expect(linked).toHaveLength(1);
    const parent = db.user.rows[0];
    expect(parent.email).toBe("new.parent@example.com");
    expect(parent.passwordSetRequired).toBe(true);
    expect(await bcrypt.compare("Password123!", parent.passwordHash as string)).toBe(false);
    expect(invites).toHaveLength(1);
    expect(invites[0].url).toContain("/set-password?token=");
    // only the hash of the token is stored
    expect(JSON.stringify(db.passwordSetToken.rows)).not.toContain(tokenFrom(invites[0].url));

    expect((await login("new.parent@example.com", "Password123!")).error).toBe("INVALID_CREDENTIALS");

    const token = tokenFrom(invites[0].url);
    expect((await consumePasswordSetToken(token, "short")).error).toBe("PASSWORD_TOO_SHORT");
    const ok = await consumePasswordSetToken(token, "a long family passphrase");
    expect("ok" in ok && ok.ok).toBe(true);
    expect((await consumePasswordSetToken(token, "another long passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );

    const session = await login("new.parent@example.com", "a long family passphrase");
    expect(session.error).toBeUndefined();
  });

  it("a fresh invite invalidates the previous link", async () => {
    const first = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["x@example.com"], actorId: "s", actorRole: "SENCO",
    });
    const second = await linkParentsByEmail({
      pupilId: "p2", tenantId: "school_a", parentEmails: ["x@example.com"], actorId: "s", actorRole: "SENCO",
    });
    expect((await consumePasswordSetToken(tokenFrom(first.invites[0].url), "a long family passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );
    const ok = await consumePasswordSetToken(tokenFrom(second.invites[0].url), "a long family passphrase");
    expect("ok" in ok).toBe(true);
  });

  it("expired links are refused", async () => {
    const { invites } = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["y@example.com"], actorId: "s", actorRole: "SENCO",
    });
    db.passwordSetToken.rows[0].expiresAt = new Date(Date.now() - 1000);
    expect((await consumePasswordSetToken(tokenFrom(invites[0].url), "a long family passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );
  });

  it("does not issue invites for parents who already set a password", async () => {
    db.user.rows.push({ id: "par", email: "z@example.com", role: "PARENT", passwordSetRequired: false });
    const { invites } = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["z@example.com"], actorId: "s", actorRole: "SENCO",
    });
    expect(invites).toHaveLength(0);
  });
});

describe("MFA is set up only through the one-time link (finding 3)", () => {
  async function invitedStaff(over: Record<string, unknown> = {}) {
    const row = {
      id: "staff1", email: "new.ta@school.test", name: "New TA", role: "TA", organisationId: "school_a",
      identityPool: "professional", passwordHash: await unusablePasswordHash(), passwordSetRequired: true,
      mfaEnabled: true, mfaSecret: null, mfaPendingSecret: null, mfaLastUsedStep: null,
      failedLoginCount: 0, lockedUntil: null, accessRevokedAt: null, accessExpiresAt: null, ...over,
    };
    db.user.rows.push(row);
    const { url } = await createPasswordSetToken({ userId: row.id, createdById: "senco" });
    return { row, token: tokenFrom(url) };
  }
  const PASS = "a long staff passphrase";

  it("the link shows the secret, and the account cannot be finished without a code from it", async () => {
    const { row, token } = await invitedStaff();
    const info = await describePasswordSetToken(token);
    expect(info.valid).toBe(true);
    const secret = info.valid && info.mfaEnrolment ? info.mfaEnrolment.secret : "";
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(info.valid && info.mfaEnrolment?.otpauthUri).toContain("new.ta%40school.test");
    // Showing the link twice gives the same secret, so a reload does not break an app already set up.
    const again = await describePasswordSetToken(token);
    expect(again.valid && again.mfaEnrolment?.secret).toBe(secret);

    expect((await consumePasswordSetToken(token, PASS)).error).toBe("MFA_CODE_REQUIRED");
    const wrong = totp(secret) === "000000" ? "111111" : "000000";
    expect((await consumePasswordSetToken(token, PASS, undefined, wrong)).error).toBe("MFA_INVALID");
    // Neither attempt used up the link or changed the account.
    expect(row.passwordSetRequired).toBe(true);
    expect(row.mfaSecret).toBeNull();

    const ok = await consumePasswordSetToken(token, PASS, undefined, totp(secret));
    expect("ok" in ok && ok.ok).toBe(true);
    expect(row.mfaSecret).toBe(secret);
    expect(row.mfaPendingSecret).toBeNull();
    expect(db.auditEvent.rows.map((a) => a.action)).toContain("AUTH_MFA_ENROLLED");

    // Sign-in now needs a fresh code; the code used at set-up cannot be replayed.
    expect((await login(row.email, PASS)).error).toBe("MFA_REQUIRED");
    expect((await login(row.email, PASS, { mfaCode: totp(secret) })).error).toBe("MFA_INVALID");
  });

  it("an account with a known password but no MFA can only set it up through a new set-up link", async () => {
    const { row } = await invitedStaff({ passwordSetRequired: false, passwordHash: bcrypt.hashSync(PASS, 4) });
    expect((await login(row.email, PASS)).error).toBe("MFA_NOT_SET_UP");
    const { url } = await createPasswordSetToken({ userId: row.id, createdById: "admin", purpose: "RESET" });
    const token = tokenFrom(url);
    const info = await describePasswordSetToken(token);
    const secret = info.valid && info.mfaEnrolment ? info.mfaEnrolment.secret : "";
    expect(secret).not.toBe("");
    expect("ok" in (await consumePasswordSetToken(token, "another long passphrase", undefined, totp(secret)))).toBe(true);
    expect(row.mfaSecret).toBe(secret);
  });

  it("links for accounts already enrolled, or without MFA, ask for no code and keep the existing secret", async () => {
    const existing = generateTotpSecret();
    const { row, token } = await invitedStaff({ passwordSetRequired: false, mfaSecret: existing });
    const info = await describePasswordSetToken(token);
    expect(info.valid && info.mfaEnrolment).toBeNull();
    expect("ok" in (await consumePasswordSetToken(token, PASS))).toBe(true);
    expect(row.mfaSecret).toBe(existing);
  });

  it("a used or unknown link reveals no secret", async () => {
    const { token } = await invitedStaff();
    expect(await describePasswordSetToken("not-a-token")).toEqual({ valid: false });
    db.passwordSetToken.rows[0].usedAt = new Date();
    expect(await describePasswordSetToken(token)).toEqual({ valid: false });
  });
});
