import { cookies } from "next/headers";
import { prisma } from "./db";
import { randomBytes } from "crypto";
import { hashToken, newSessionToken, verifyPassword, hashPassword } from "./crypto";
import { writeAudit } from "./audit";
import { isValidTotpSecret, verifyTotp } from "./totp";
import type { Role, User } from "@prisma/client";

export const COOKIE = "esend_session";
export const IDLE_MS = 1000 * 60 * 60 * 8; // 8h absolute window from last activity
const SLIDE_THRESHOLD_MS = 1000 * 60 * 15; // renew cookie if < 15m left or periodically

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  organisationId: string | null;
  identityPool: string;
  mfaEnabled: boolean;
};

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MS = 1000 * 60 * 15;

/**
 * Login errors. Before the password is proven, every failure is INVALID_CREDENTIALS, so the answer never
 * shows whether an email has an account, is locked, or is still waiting for its invite to be used.
 * The other errors only follow a correct password.
 */
export type LoginResult =
  | { error: "INVALID_CREDENTIALS" | "ACCESS_REVOKED" | "ACCESS_EXPIRED" | "MFA_REQUIRED" | "MFA_INVALID" | "MFA_NOT_SET_UP" }
  | { error?: undefined; token: string; user: SessionUser; expiresAt: Date };

/** Whether this account must set up MFA, which only its invite or set-up link can do. */
export function needsMfaEnrolment(user: Pick<User, "mfaEnabled" | "mfaSecret">) {
  return user.mfaEnabled && !isValidTotpSecret(user.mfaSecret);
}

// A hash of a random password: unknown emails are checked against it so they take as long as real ones.
let dummyHash: Promise<string> | null = null;
function timingDummyHash() {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHash;
}

async function recordLoginFailure(user: User, ip?: string, reason?: string) {
  const count = user.failedLoginCount + 1;
  const lock = count >= MAX_FAILED_LOGINS;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: lock ? 0 : count,
      lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MS) : user.lockedUntil,
    },
  });
  await writeAudit({
    tenantId: user.organisationId,
    actorId: user.id,
    actorRole: user.role,
    action: lock ? "AUTH_LOCKOUT" : "AUTH_LOGIN_FAILED",
    entityType: "User",
    entityId: user.id,
    after: { reason },
    ip,
  });
}

export async function login(
  email: string,
  password: string,
  opts?: { mfaCode?: string; ip?: string }
): Promise<LoginResult> {
  if (typeof email !== "string" || typeof password !== "string") {
    return { error: "INVALID_CREDENTIALS" };
  }
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) {
    await verifyPassword(password, await timingDummyHash());
    return { error: "INVALID_CREDENTIALS" };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    // Same answer and the same work as a wrong password, and no password check, so a lockout is not an oracle.
    await verifyPassword(password, await timingDummyHash());
    return { error: "INVALID_CREDENTIALS" };
  }
  // Invited accounts that have not used their link carry a random hash nobody knows, so this fails for them too.
  const ok = (await verifyPassword(password, user.passwordHash)) && !user.passwordSetRequired;
  if (!ok) {
    await recordLoginFailure(user, opts?.ip, user.passwordSetRequired ? "password_not_set" : "password");
    return { error: "INVALID_CREDENTIALS" };
  }
  if (user.accessRevokedAt) return { error: "ACCESS_REVOKED" };
  if (user.accessExpiresAt && user.accessExpiresAt < new Date()) return { error: "ACCESS_EXPIRED" };

  if (user.mfaEnabled) {
    // MFA is set up only through the account's one-time invite or set-up link, never by whoever knows
    // the password first (see consumePasswordSetToken).
    if (needsMfaEnrolment(user)) return { error: "MFA_NOT_SET_UP" };
    const secret = user.mfaSecret as string;
    const code = (opts?.mfaCode || "").replace(/\s+/g, "");
    if (!code) return { error: "MFA_REQUIRED" };
    const step = verifyTotp(secret, code, { afterStep: user.mfaLastUsedStep });
    if (step === null) {
      await recordLoginFailure(user, opts?.ip, "mfa");
      return { error: "MFA_INVALID" };
    }
    // Conditional write so two parallel requests cannot both spend the same code.
    const claimed = await prisma.user.updateMany({
      where: { id: user.id, OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }] },
      data: { mfaLastUsedStep: step },
    });
    if (claimed.count !== 1) return { error: "MFA_INVALID" };
  }

  if (user.failedLoginCount || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
  }

  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + IDLE_MS);
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
  });
  await writeAudit({
    tenantId: user.organisationId,
    actorId: user.id,
    actorRole: user.role,
    action: "AUTH_LOGIN",
    entityType: "User",
    entityId: user.id,
    ip: opts?.ip,
  });
  return { token, user: toSessionUser(user), expiresAt };
}

export async function revokeAllSessions(
  userId: string,
  actorId: string,
  actorRole: Role,
  tenantId?: string | null
) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.user.update({
    where: { id: userId },
    data: { accessRevokedAt: new Date() },
  });
  await writeAudit({
    tenantId,
    actorId,
    actorRole,
    action: "ACCESS_REVOKE_IMMEDIATE",
    entityType: "User",
    entityId: userId,
  });
}

export async function logoutCurrentSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return;
  await prisma.session.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Returns user and optionally a renewed cookie expiry for sliding sessions. */
export async function getSessionUserPayload(opts?: {
  slide?: boolean;
}): Promise<{ user: SessionUser; renewExpiresAt?: Date } | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.accessRevokedAt) return null;
  if (session.user.accessExpiresAt && session.user.accessExpiresAt < new Date()) return null;

  const now = Date.now();
  let renewExpiresAt: Date | undefined;
  const msLeft = session.expiresAt.getTime() - now;
  if (opts?.slide !== false) {
    const shouldSlide = msLeft < IDLE_MS - SLIDE_THRESHOLD_MS || msLeft < 1000 * 60 * 30;
    if (shouldSlide) {
      renewExpiresAt = new Date(now + IDLE_MS);
      await prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(), expiresAt: renewExpiresAt },
      });
    } else {
      await prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
    }
  }

  return { user: toSessionUser(session.user), renewExpiresAt };
}

/** Convenience for server components that only need the user. */
export async function requireUser(): Promise<SessionUser> {
  const s = await getSessionUserPayload({ slide: true });
  if (!s) throw new Error("UNAUTHENTICATED");
  return s.user;
}

export function sessionCookieOptions(token: string, expiresAt: Date) {
  // Secure only when explicitly enabled (real HTTPS). Local Docker on http://localhost
  // must keep Secure=false or non-browser clients drop the session cookie.
  const secure =
    process.env.COOKIE_SECURE === "true" ||
    process.env.COOKIE_SECURE === "1" ||
    process.env.FORCE_HTTPS === "true";
  return {
    name: COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    expires: expiresAt,
  };
}

export function clearSessionCookie() {
  return {
    name: COOKIE,
    value: "",
    httpOnly: true,
    path: "/",
    expires: new Date(0),
  };
}

function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organisationId: user.organisationId,
    identityPool: user.identityPool,
    mfaEnabled: user.mfaEnabled,
  };
}

export { hashPassword };


/** Page/API helper — returns user and slides session when active. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const s = await getSessionUserPayload({ slide: true });
  return s?.user ?? null;
}

export async function getSessionWithRenewal() {
  return getSessionUserPayload({ slide: true });
}
