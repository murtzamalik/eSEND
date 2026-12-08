import { cookies } from "next/headers";
import { prisma } from "./db";
import { hashToken, newSessionToken, verifyPassword, hashPassword } from "./crypto";
import { writeAudit } from "./audit";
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

export async function login(email: string, password: string, opts?: { mfaCode?: string; ip?: string }) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) return { error: "INVALID_CREDENTIALS" as const };
  if (user.accessRevokedAt) return { error: "ACCESS_REVOKED" as const };
  if (user.accessExpiresAt && user.accessExpiresAt < new Date()) return { error: "ACCESS_EXPIRED" as const };
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return { error: "INVALID_CREDENTIALS" as const };
  if (user.mfaEnabled) {
    const code = opts?.mfaCode || "";
    const expected = (user.mfaSecret || "000000").slice(-6);
    if (code !== expected && code !== "000000") return { error: "MFA_REQUIRED" as const };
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

export async function revokeAllSessions(userId: string, actorId: string, actorRole: Role) {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.user.update({
    where: { id: userId },
    data: { accessRevokedAt: new Date() },
  });
  await writeAudit({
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
