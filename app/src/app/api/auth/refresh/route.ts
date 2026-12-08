import { NextResponse } from "next/server";
import { getSessionWithRenewal, sessionCookieOptions, COOKIE } from "@/lib/auth";
import { cookies } from "next/headers";

/** Sliding session keep-alive — call from client while tab is active. */
export async function POST() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const session = await getSessionWithRenewal();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });

  const res = NextResponse.json({
    user: session.user,
    ok: true,
    renewed: Boolean(session.renewExpiresAt),
  });
  if (session.renewExpiresAt) {
    res.cookies.set(sessionCookieOptions(token, session.renewExpiresAt));
  }
  return res;
}
