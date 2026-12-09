import { NextResponse } from "next/server";
import { consumePasswordSetToken, lookupPasswordSetToken } from "@/lib/invites";

/** Check an invite link before showing the form. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const row = await lookupPasswordSetToken(token);
  return NextResponse.json({ valid: Boolean(row) }, { headers: { "Cache-Control": "no-store" } });
}

/** Redeem a one-time invite/reset link and set the account password. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const result = await consumePasswordSetToken(
    typeof body.token === "string" ? body.token : "",
    body.password,
    req.headers.get("x-forwarded-for") ?? undefined
  );
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, email: result.email });
}
