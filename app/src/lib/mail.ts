import { prisma } from "./db";
import { appBaseUrl } from "./invites";

/**
 * Provider-neutral email (L1, I2, B4, invites). Code everywhere calls `queueEmail`; a job calls
 * `deliverQueued`, which hands each message to the adapter chosen by MAIL_PROVIDER:
 *   - unset or "none": messages stay queued (nothing leaves the app; links are still shown on screen)
 *   - "log": development only, prints the message to the server log and marks it sent
 *   - "http": POSTs { to, subject, text } as JSON to MAIL_HTTP_URL with `Authorization: Bearer MAIL_HTTP_TOKEN`
 * A real provider (GOV.UK Notify, Microsoft 365, SendGrid...) is one more adapter once Q2 is answered.
 */

/** Fixed wording. No names, no pupil details: the link is the only content (L1). */
export const TEMPLATES = {
  invite: { subject: "You have been invited to eSEND", text: "You have been given an eSEND account. Use this link to set your password. It works once and expires in 7 days." },
  reset: { subject: "Set a new eSEND password", text: "Use this link to set a new eSEND password. It works once and expires in 7 days." },
  alert: { subject: "You have something new in eSEND", text: "There is something new for you in eSEND. Sign in to see it." },
  reviewRequest: { subject: "Your contribution is requested for a review", text: "You have been asked to contribute to an annual review in eSEND. Sign in to see the request and its deadline." },
  reviewReminder: { subject: "Reminder: a review contribution is due", text: "A contribution you were asked for is due soon. Sign in to eSEND to send it." },

} as const;
export type Template = keyof typeof TEMPLATES;

export type OutgoingEmail = { to: string; subject: string; text: string };
export type MailAdapter = { name: string; send(msg: OutgoingEmail): Promise<void> } | null;

/** Do not send the same kind of alert to the same person more than once an hour. */
const ALERT_COOL_OFF_MS = 60 * 60 * 1000;

export function fullLink(link: string) {
  return /^https?:\/\//.test(link) ? link : `${appBaseUrl()}${link.startsWith("/") ? "" : "/"}${link}`;
}

export async function queueEmail(params: { toEmail: string; toUserId?: string | null; template: Template; link: string }) {
  const toEmail = params.toEmail.trim().toLowerCase();
  if (!toEmail.includes("@")) return null;
  if (params.toUserId && (params.template === "alert" || params.template === "reviewReminder")) {
    const recent = await prisma.emailOutbox.findFirst({
      where: { toUserId: params.toUserId, template: params.template, createdAt: { gte: new Date(Date.now() - ALERT_COOL_OFF_MS) } },
    });
    if (recent) return null;
  }
  return prisma.emailOutbox.create({ data: { toEmail, toUserId: params.toUserId ?? null, template: params.template, link: fullLink(params.link), status: "QUEUED", attempts: 0 } });
}

/** Queue for users by id, honouring their "email me" preference (default on) and skipping revoked accounts. */
export async function queueEmailForUsers(userIds: string[], template: Template, link: string) {
  if (!userIds.length) return 0;
  const [users, prefs] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, accessRevokedAt: true } }),
    prisma.notificationPreference.findMany({ where: { userId: { in: userIds } } }),
  ]);
  const off = new Set(prefs.filter((p) => (p.json as Record<string, unknown> | null)?.email === false).map((p) => p.userId));
  let n = 0;
  for (const u of users) {
    if (u.accessRevokedAt || off.has(u.id)) continue;
    if (await queueEmail({ toEmail: u.email, toUserId: u.id, template, link })) n++;
  }
  return n;
}

export function adapterFromEnv(env: NodeJS.ProcessEnv = process.env): MailAdapter {
  const provider = (env.MAIL_PROVIDER || "none").toLowerCase();
  if (provider === "log") {
    if (env.NODE_ENV === "production") throw new Error("MAIL_PROVIDER=log is for development only");
    return { name: "log", send: async (m) => console.info(`[mail] to=${m.to} subject="${m.subject}"\n${m.text}`) };
  }
  if (provider === "http") {
    const url = env.MAIL_HTTP_URL;
    if (!url || !url.startsWith("https://")) throw new Error("MAIL_HTTP_URL must be an https URL");
    return {
      name: "http",
      send: async (m) => {
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.MAIL_HTTP_TOKEN ?? ""}` }, body: JSON.stringify(m) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      },
    };
  }
  return null;
}

const MAX_ATTEMPTS = 5;

/** Send what is queued. Returns counts. Links are wiped from sent rows. */
export async function deliverQueued(adapter: MailAdapter = adapterFromEnv(), limit = 200) {
  if (!adapter) return { sent: 0, failed: 0, waiting: await prisma.emailOutbox.count({ where: { status: "QUEUED" } }) };
  const batch = await prisma.emailOutbox.findMany({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" }, take: limit });
  let sent = 0;
  let failed = 0;
  for (const m of batch) {
    const t = TEMPLATES[m.template as Template];
    if (!t) {
      await prisma.emailOutbox.update({ where: { id: m.id }, data: { status: "FAILED", lastError: "UNKNOWN_TEMPLATE", link: null } });
      failed++;
      continue;
    }
    try {
      await adapter.send({ to: m.toEmail, subject: t.subject, text: `${t.text}\n\n${m.link ?? appBaseUrl()}\n\nIf you were not expecting this, you can ignore it.` });
      await prisma.emailOutbox.update({ where: { id: m.id }, data: { status: "SENT", sentAt: new Date(), attempts: m.attempts + 1, link: null } });
      sent++;
    } catch (e) {
      const attempts = m.attempts + 1;
      await prisma.emailOutbox.update({
        where: { id: m.id },
        data: { attempts, lastError: String((e as Error).message).slice(0, 200), status: attempts >= MAX_ATTEMPTS ? "FAILED" : "QUEUED", link: attempts >= MAX_ATTEMPTS ? null : m.link },
      });
      failed++;
    }
  }
  return { sent, failed, waiting: await prisma.emailOutbox.count({ where: { status: "QUEUED" } }) };
}

/** I2/I4: nightly reminder to contributors whose request is due within `days` days and not yet sent. */
export async function queueReviewReminders(now = new Date(), days = 3) {
  const soon = new Date(now.getTime() + days * 86_400_000);
  const due = await prisma.reviewContribution.findMany({ where: { status: "OUTSTANDING", dueDate: { gte: now, lte: soon } } });
  const ids = [...new Set(due.map((c) => c.contributorUserId).filter((x): x is string => Boolean(x)))];
  return queueEmailForUsers(ids, "reviewReminder", "/app/alerts");
}
