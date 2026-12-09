import { NextResponse } from "next/server";
import { notifyOverdue } from "@/lib/notify";
import { timingSafeEqual } from "crypto";
import { regenerateAll } from "@/lib/provision-setup";
import { endExpiredCovers } from "@/lib/staff";
import { deliverQueued, queueReviewReminders } from "@/lib/mail";
import { notifyRightsDue } from "@/lib/rights";

/**
 * Nightly top-up of expected sessions (C3). Call with header `Authorization: Bearer $CRON_SECRET`
 * from the host's scheduler. Disabled when CRON_SECRET is not set.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = Boolean(secret) && given.length === secret!.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret!));
  if (!ok) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const coversEnded = await endExpiredCovers();
  const overdueAlerts = await notifyOverdue();
  const reviewReminders = await queueReviewReminders();
  const rightsAlerts = await notifyRightsDue();
  const mail = await deliverQueued();
  return NextResponse.json({ ...(await regenerateAll()), coversEnded, overdueAlerts, reviewReminders, rightsAlerts, mail });
}
