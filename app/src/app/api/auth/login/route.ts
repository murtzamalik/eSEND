import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { login, sessionCookieOptions } from "@/lib/auth";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await login(body.email, body.password, {
    mfaCode: typeof body.mfaCode === "string" ? body.mfaCode : undefined,
    ip: req.headers.get("x-forwarded-for") ?? undefined,
  });
  if (result.error === "MFA_ENROLL_REQUIRED") {
    // Only reached after a correct password: show the new secret so the user can add it to an app.
    const qrDataUrl = await QRCode.toDataURL(result.enrollment.otpauthUri, { margin: 1, width: 200 });
    return NextResponse.json(
      {
        error: result.error,
        codeRejected: Boolean(result.codeRejected),
        enrollment: { ...result.enrollment, qrDataUrl },
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.error === "ACCOUNT_LOCKED" ? 429 : 401 });
  }
  const res = NextResponse.json({ user: result.user });
  res.cookies.set(sessionCookieOptions(result.token, result.expiresAt));
  return res;
}
