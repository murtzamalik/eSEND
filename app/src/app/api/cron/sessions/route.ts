import { NextResponse } from "next/server";
import { notifyOverdue } from "@/lib/notify";
import { timingSafeEqual } from "crypto";
import { regenerateAll } from "@/lib/provision-setup";
import { endExpiredCovers } from "@/lib/staff";
import { deliverQueued, queueReviewReminders } from "@/lib/mail";
import { notifyRightsDue } from "@/lib/rights";
import { notifyStatutoryOverdue, queueWeeklyDigests } from "@/lib/digest";
import { sendRequestPrompts } from "@/lib/requests";

/**
 * Nightly top-up of expected sessions (C3). Call with header `Authorization: Bearer $CRON_SECRET`
 * from the host's scheduler. Disabled when CRON_SECRET is not set.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = Boolean(secret) && given.length === secret!.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret!));
  if (!ok) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  // Each step runs on its own, so one failure (for example a mis-set mail provider) does not stop the rest.
  const errors: string[] = [];
  const step = async <T,>(name: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      console.error(`[cron] ${name} failed`, e);
      errors.push(`${name}: ${(e as Error).message}`);
      return null;
    }
  };
  const sessions = await step("sessions", () => regenerateAll());
  const coversEnded = await step("covers", () => endExpiredCovers());
  const overdueAlerts = await step("overdue", () => notifyOverdue());
  const reviewReminders = await step("reviewReminders", () => queueReviewReminders());
  const rightsAlerts = await step("rightsAlerts", () => notifyRightsDue());
  const statutoryAlerts = await step("statutoryAlerts", () => notifyStatutoryOverdue());
  const requestPrompts = await step("requestPrompts", () => sendRequestPrompts());
  const digests = await step("weeklyDigest", () => queueWeeklyDigests());
  const mail = await step("mail", () => deliverQueued());
  return NextResponse.json({ ...(sessions ?? {}), coversEnded, overdueAlerts, reviewReminders, rightsAlerts, statutoryAlerts, requestPrompts, digests, mail, errors }, { status: errors.length ? 207 : 200 });
}
