import { NextResponse } from "next/server";
import { COOKIE, getSessionWithRenewal, sessionCookieOptions } from "@/lib/auth";
import { cookies } from "next/headers";

export async function GET() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  const session = await getSessionWithRenewal();
  if (!session || !token) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const res = NextResponse.json({ user: session.user });
  if (session.renewExpiresAt) {
    res.cookies.set(sessionCookieOptions(token, session.renewExpiresAt));
  }
  return res;
}
