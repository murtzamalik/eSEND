import { NextResponse } from "next/server";
import { notifyApprovers } from "@/lib/notify";
import type { Audience, DeliveryStatus } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { logDelivery } from "@/lib/delivery";
import { prisma } from "@/lib/db";
import { AuthzError, PROFESSIONAL_ROLES, requirePupilAccess, withAuthz } from "@/lib/authz";
import { coveredUserIds } from "@/lib/staff";

const STATUSES: DeliveryStatus[] = ["DELIVERED", "PARTIAL", "MISSED", "CANCELLED", "ALTERED"];
const AUDIENCES: Audience[] = ["STAFF", "SENCO_ONLY", "PARENT", "LA", "HEALTH", "SOCIAL_CARE", "CUSTOM"];

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "record");

    // The provision (and session) must belong to this pupil; the plan version comes from the provision.
    const provision = await prisma.provisionItem.findUnique({ where: { id: String(body.provisionItemId || "") } });
    if (!provision || provision.pupilId !== pupil.id) throw new AuthzError("PROVISION_NOT_FOR_PUPIL", 400);
    // D6: an outside service records only the provision it was made responsible for.
    if (
      PROFESSIONAL_ROLES.includes(user.role) &&
      provision.assigneeUserId !== user.id &&
      !(await coveredUserIds(user.id)).includes(provision.assigneeUserId ?? "")
    ) {
      throw new AuthzError("NOT_YOUR_SERVICE", 403);
    }
    let expectedSessionId: string | undefined;
    if (body.expectedSessionId) {
      const session = await prisma.expectedSession.findUnique({ where: { id: String(body.expectedSessionId) } });
      if (!session || session.provisionItemId !== provision.id) throw new AuthzError("SESSION_NOT_FOR_PROVISION", 400);
      expectedSessionId = session.id;
    }
    if (!STATUSES.includes(body.status)) throw new AuthzError("INVALID_STATUS", 400);

    try {
      const record = await logDelivery({
        expectedSessionId,
        provisionItemId: provision.id,
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        planVersionId: provision.planVersionId,
        authorId: user.id,
        authorRole: user.role,
        status: body.status,
        reason: typeof body.reason === "string" ? body.reason : undefined,
        note: typeof body.note === "string" ? body.note : undefined,
        occurredAt: new Date(body.occurredAt || Date.now()),
        durationMinutes: Number.isFinite(body.durationMinutes) ? body.durationMinutes : undefined,
        audience: AUDIENCES.includes(body.audience) ? body.audience : undefined,
        autoPublishSimple: body.autoPublishSimple === false ? false : undefined,
        sensitivity: body.sensitivity,
      });
      if (record.approvalStatus === "SUBMITTED") await notifyApprovers(pupil.tenantId, pupil.id);
      return NextResponse.json({ record });
    } catch (e) {
      const err = e as Error & { code?: string };
      return NextResponse.json({ error: err.code || err.message }, { status: 400 });
    }
  });
}
