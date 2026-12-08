import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { reviewDelivery } from "@/lib/delivery";
import { canApprove } from "@/lib/rbac";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canApprove(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const body = await req.json();
  const record = await reviewDelivery({
    recordId: body.recordId,
    actorId: user.id,
    actorRole: user.role,
    decision: body.decision,
    comment: body.comment,
    note: body.note,
  });
  return NextResponse.json({ record });
}
