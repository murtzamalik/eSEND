import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { regenerateAll } from "@/lib/provision-setup";

/**
 * Nightly top-up of expected sessions (C3). Call with header `Authorization: Bearer $CRON_SECRET`
 * from the host's scheduler. Disabled when CRON_SECRET is not set.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = Boolean(secret) && given.length === secret!.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret!));
  if (!ok) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return NextResponse.json(await regenerateAll());
}
