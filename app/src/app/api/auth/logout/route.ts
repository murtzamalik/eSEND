import { NextResponse } from "next/server";
import { clearSessionCookie, logoutCurrentSession } from "@/lib/auth";

export async function POST() {
  await logoutCurrentSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(clearSessionCookie());
  return res;
}
