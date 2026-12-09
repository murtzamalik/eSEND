import { NextResponse } from "next/server";
import type { DeliveryStatus } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireDeliveryRecordAccess, withAuthz } from "@/lib/authz";
import { isDeliveryReason } from "@/lib/delivery-reasons";
import { cleanText } from "@/lib/input";
import { notifyApprovers } from "@/lib/notify";
import { writeAudit } from "@/lib/audit";

const STATUSES: DeliveryStatus[] = ["DELIVERED", "PARTIAL", "MISSED", "CANCELLED", "ALTERED"];

/**
 * D4: the author corrects their own delivery record. { status?, reason?, note?, why } The previous version
 * is kept in the record's history; a correction to a narrative note goes back for approval.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  return withAuthz(async () => {
    const { record, pupil } = await requireDeliveryRecordAccess(user, id, "record");
    if (record.authorId !== user.id) throw new AuthzError("NOT_YOUR_RECORD", 403);
    if (record.approvalStatus === "WITHDRAWN") throw new AuthzError("WITHDRAWN", 409);
    const b = await req.json().catch(() => ({}));
    const why = cleanText(b.why, 500);
    if (!why) throw new AuthzError("REASON_FOR_CHANGE_REQUIRED", 400);
    const status: DeliveryStatus = b.status === undefined ? record.status : b.status;
    if (!STATUSES.includes(status)) throw new AuthzError("INVALID_STATUS", 400);
    const reason = status === "DELIVERED" ? null : b.reason === undefined ? record.reason : b.reason;
    if (status !== "DELIVERED" && !isDeliveryReason(reason)) throw new AuthzError("REASON_REQUIRED", 400);
    const note = b.note === undefined ? record.note : cleanText(b.note) || null;
    const narrativeChanged = (note ?? "") !== (record.note ?? "");

    await prisma.recordHistory.create({ data: { deliveryRecordId: record.id, version: record.version, snapshotJson: JSON.parse(JSON.stringify(record)), editedById: user.id, comment: why } });
    const updated = await prisma.deliveryRecord.update({
      where: { id: record.id },
      data: { status, reason, note, version: record.version + 1, approvalStatus: narrativeChanged && note ? "SUBMITTED" : record.approvalStatus },
    });
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "DELIVERY_CORRECTED", entityType: "DeliveryRecord", entityId: record.id, before: { status: record.status, reason: record.reason, note: record.note }, after: { status, reason, note, why } });
    if (narrativeChanged && note) await notifyApprovers(pupil.tenantId, pupil.id);
    return NextResponse.json({ record: updated });
  });
}
