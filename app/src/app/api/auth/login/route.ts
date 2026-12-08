import { NextResponse } from "next/server";
import { login, sessionCookieOptions } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json();
  const result = await login(body.email, body.password, {
    mfaCode: body.mfaCode,
    ip: req.headers.get("x-forwarded-for") ?? undefined,
  });
  if ("error" in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }
  const res = NextResponse.json({ user: result.user });
  const cookie = sessionCookieOptions(result.token!, result.expiresAt!);
  res.cookies.set(cookie);
  return res;
}
