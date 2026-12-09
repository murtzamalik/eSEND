import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { consumePasswordSetToken, describePasswordSetToken } from "@/lib/invites";

const NO_STORE = { "Cache-Control": "no-store" };

/** Check an invite link before showing the form, and give the MFA set-up details when the account needs them. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const info = await describePasswordSetToken(token);
  if (!info.valid || !info.mfaEnrolment) return NextResponse.json({ valid: info.valid }, { headers: NO_STORE });
  const qrDataUrl = await QRCode.toDataURL(info.mfaEnrolment.otpauthUri, { margin: 1, width: 200 });
  return NextResponse.json({ valid: true, mfaEnrolment: { ...info.mfaEnrolment, qrDataUrl } }, { headers: NO_STORE });
}

/** Redeem a one-time invite/reset link: set the password and, where needed, finish MFA set-up. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await consumePasswordSetToken(
    typeof body.token === "string" ? body.token : "",
    body.password,
    req.headers.get("x-forwarded-for") ?? undefined,
    typeof body.mfaCode === "string" ? body.mfaCode : undefined
  );
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ ok: true, email: result.email }, { headers: NO_STORE });
}
