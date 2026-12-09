import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { reviewDelivery } from "@/lib/delivery";
import { canApprove } from "@/lib/rbac";
import { AuthzError, requireDeliveryRecordAccess, withAuthz } from "@/lib/authz";

const DECISIONS = ["APPROVE", "RETURN", "REJECT", "EDIT"] as const;

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canApprove(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    if (!DECISIONS.includes(body.decision)) throw new AuthzError("INVALID_DECISION", 400);
    // Approvals belong to the pupil's home school leadership.
    await requireDeliveryRecordAccess(user, body.recordId, "home");
    const record = await reviewDelivery({
      recordId: body.recordId,
      actorId: user.id,
      actorRole: user.role,
      decision: body.decision,
      comment: body.comment,
      note: body.note,
    });
    return NextResponse.json({ record });
  });
}
