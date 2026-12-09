import { randomBytes } from "crypto";
import { prisma } from "./db";
import { hashPassword, hashToken } from "./crypto";
import { writeAudit } from "./audit";
import { generateTotpSecret, isValidTotpSecret, otpauthUri, verifyTotp } from "./totp";

export type MfaEnrolment = { secret: string; otpauthUri: string };

function linkNeedsMfa(user: { mfaEnabled: boolean; mfaSecret: string | null }) {
  return user.mfaEnabled && !isValidTotpSecret(user.mfaSecret);
}

export const INVITE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const MIN_PASSWORD_LENGTH = 12;

/** A bcrypt hash of 32 random bytes: nobody knows the password, so the account cannot be used until set. */
export async function unusablePasswordHash() {
  return hashPassword(randomBytes(32).toString("hex"));
}

export function appBaseUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function inviteUrl(token: string) {
  return `${appBaseUrl()}/set-password?token=${encodeURIComponent(token)}`;
}

/**
 * Issue a one-time set-password link. Any earlier unused link for the same user stops working.
 * Only the SHA-256 of the token is stored.
 */
export async function createPasswordSetToken(params: {
  userId: string;
  createdById?: string;
  purpose?: "INVITE" | "RESET";
}) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await prisma.passwordSetToken.updateMany({
    where: { userId: params.userId, usedAt: null },
    data: { usedAt: now },
  });
  await prisma.passwordSetToken.create({
    data: {
      userId: params.userId,
      tokenHash: hashToken(token),
      purpose: params.purpose || "INVITE",
      expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
      createdById: params.createdById,
    },
  });
  const url = inviteUrl(token);
  // Q2-ready: queued for whichever email provider is configured; the link is still returned for the screen.
  const target = await prisma.user.findUnique({ where: { id: params.userId }, select: { email: true } });
  if (target?.email) {
    const { queueEmail } = await import("./mail");
    await queueEmail({ toEmail: target.email, toUserId: params.userId, template: params.purpose === "RESET" ? "reset" : "invite", link: url });
  }
  return { token, url };
}

export function validateNewPassword(password: unknown): string | null {
  if (typeof password !== "string") return "PASSWORD_REQUIRED";
  if (password.length < MIN_PASSWORD_LENGTH) return "PASSWORD_TOO_SHORT";
  if (password.length > 200) return "PASSWORD_TOO_LONG";
  if (/^password/i.test(password)) return "PASSWORD_TOO_WEAK";
  return null;
}

export async function lookupPasswordSetToken(token: string) {
  if (!token || typeof token !== "string") return null;
  const row = await prisma.passwordSetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

/**
 * Check a link before the form is shown. For an account that needs MFA and has not set it up yet, this also
 * returns the authenticator secret to add: only the holder of the one-time link ever sees it (finding 3).
 */
export async function describePasswordSetToken(token: string): Promise<{ valid: false } | { valid: true; mfaEnrolment: MfaEnrolment | null }> {
  const row = await lookupPasswordSetToken(token);
  if (!row) return { valid: false };
  const user = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!user) return { valid: false };
  if (!linkNeedsMfa(user)) return { valid: true, mfaEnrolment: null };
  let pending = isValidTotpSecret(user.mfaPendingSecret) ? user.mfaPendingSecret : null;
  if (!pending) {
    pending = generateTotpSecret();
    await prisma.user.update({ where: { id: user.id }, data: { mfaPendingSecret: pending } });
  }
  return { valid: true, mfaEnrolment: { secret: pending, otpauthUri: otpauthUri(pending, user.email) } };
}

/**
 * Set the password from an invite/reset link. Single use; signs out any existing sessions.
 * An account that needs MFA must also prove its authenticator app here, with a code for the secret the link showed.
 */
export async function consumePasswordSetToken(token: string, password: unknown, ip?: string, mfaCode?: string) {
  const problem = validateNewPassword(password);
  if (problem) return { error: problem };
  const row = await lookupPasswordSetToken(token);
  if (!row) return { error: "INVALID_OR_EXPIRED_TOKEN" };

  const target = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!target) return { error: "INVALID_OR_EXPIRED_TOKEN" };
  let mfa: { secret: string; step: number } | null = null;
  if (linkNeedsMfa(target)) {
    const pending = isValidTotpSecret(target.mfaPendingSecret) ? target.mfaPendingSecret : null;
    if (!pending) return { error: "MFA_SETUP_REQUIRED" };
    const code = String(mfaCode || "").replace(/\s+/g, "");
    if (!code) return { error: "MFA_CODE_REQUIRED" };
    const step = verifyTotp(pending, code);
    // A wrong code leaves the link unused, so the person can try again.
    if (step === null) return { error: "MFA_INVALID" };
    mfa = { secret: pending, step };
  }

  // Mark used first (conditional on still unused) so a token cannot be redeemed twice in a race.
  const claimed = await prisma.passwordSetToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return { error: "INVALID_OR_EXPIRED_TOKEN" };

  const user = await prisma.user.update({
    where: { id: row.userId },
    data: {
      passwordHash: await hashPassword(password as string),
      passwordSetRequired: false,
      failedLoginCount: 0,
      lockedUntil: null,
      ...(mfa ? { mfaSecret: mfa.secret, mfaPendingSecret: null, mfaLastUsedStep: mfa.step } : {}),
    },
  });
  await prisma.session.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await writeAudit({
    tenantId: user.organisationId,
    actorId: user.id,
    actorRole: user.role,
    action: row.purpose === "RESET" ? "AUTH_PASSWORD_RESET" : "AUTH_INVITE_ACCEPTED",
    entityType: "User",
    entityId: user.id,
    ip,
  });
  if (mfa) {
    await writeAudit({
      tenantId: user.organisationId,
      actorId: user.id,
      actorRole: user.role,
      action: "AUTH_MFA_ENROLLED",
      entityType: "User",
      entityId: user.id,
      ip,
    });
  }
  return { ok: true as const, email: user.email };
}
