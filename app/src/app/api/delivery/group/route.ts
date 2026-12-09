import { NextResponse } from "next/server";
import type { DeliveryStatus } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, PROFESSIONAL_ROLES, requirePupilAccess, withAuthz } from "@/lib/authz";
import { logDelivery } from "@/lib/delivery";
import { coveredUserIds } from "@/lib/staff";
import { isDeliveryReason } from "@/lib/delivery-reasons";

const STATUSES: DeliveryStatus[] = ["DELIVERED", "PARTIAL", "MISSED", "CANCELLED"];

/**
 * D2: record one outcome for several pupils' sessions that happened together (a group session).
 * { sessionIds: string[], status, reason?, durationMinutes? }. Every session is checked before anything is
 * written, and nothing is written if any check fails. There is no shared note: a note about one pupil must
 * never land on another pupil's record, so notes are added per pupil afterwards.
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const ids: string[] = Array.isArray(b.sessionIds) ? ([...new Set(b.sessionIds.filter((x: unknown) => typeof x === "string"))] as string[]) : [];
    if (ids.length < 2) throw new AuthzError("AT_LEAST_TWO_SESSIONS", 400);
    if (ids.length > 30) throw new AuthzError("TOO_MANY_SESSIONS", 400);
    if (!STATUSES.includes(b.status)) throw new AuthzError("INVALID_STATUS", 400);
    if (b.status !== "DELIVERED" && !isDeliveryReason(b.reason)) throw new AuthzError("REASON_REQUIRED", 400);
    if (b.note) throw new AuthzError("NO_SHARED_NOTES", 400);

    const covered = await coveredUserIds(user.id);
    const prepared = [];
    for (const id of ids) {
      const session = await prisma.expectedSession.findUnique({ where: { id } });
      if (!session) throw new AuthzError("SESSION_NOT_FOUND", 404);
      const pupil = await requirePupilAccess(user, session.pupilId, "record");
      const provision = await prisma.provisionItem.findUnique({ where: { id: session.provisionItemId } });
      if (!provision || provision.pupilId !== pupil.id) throw new AuthzError("PROVISION_NOT_FOR_PUPIL", 400);
      if (PROFESSIONAL_ROLES.includes(user.role) && provision.assigneeUserId !== user.id && !covered.includes(provision.assigneeUserId ?? "")) {
        throw new AuthzError("NOT_YOUR_SERVICE", 403);
      }
      const already = await prisma.deliveryRecord.findFirst({ where: { expectedSessionId: session.id } });
      if (already) throw new AuthzError("ALREADY_RECORDED", 409);
      prepared.push({ session, pupil, provision });
    }

    const records = [];
    for (const { session, pupil, provision } of prepared) {
      records.push(
        await logDelivery({
          expectedSessionId: session.id,
          provisionItemId: provision.id,
          pupilId: pupil.id,
          tenantId: pupil.tenantId,
          planVersionId: provision.planVersionId,
          authorId: user.id,
          authorRole: user.role,
          status: b.status,
          reason: b.status === "DELIVERED" ? undefined : b.reason,
          occurredAt: session.startsAt,
          durationMinutes: Number.isInteger(b.durationMinutes) ? b.durationMinutes : undefined,
        })
      );
    }
    return NextResponse.json({ recorded: records.length, records: records.map((r) => ({ id: r.id, pupilId: r.pupilId })) });
  });
}
