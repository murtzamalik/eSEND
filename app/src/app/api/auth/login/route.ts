import { NextResponse } from "next/server";
import { login, sessionCookieOptions } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await login(body.email, body.password, {
    mfaCode: typeof body.mfaCode === "string" ? body.mfaCode : undefined,
    ip: req.headers.get("x-forwarded-for") ?? undefined,
  });
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const res = NextResponse.json({ user: result.user });
  res.cookies.set(sessionCookieOptions(result.token, result.expiresAt));
  return res;
}
