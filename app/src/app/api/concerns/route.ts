import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { raiseConcern, escalateConcern } from "@/lib/trust";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  if (body.escalateId) {
    const c = await escalateConcern(body.escalateId, user.id, user.role);
    return NextResponse.json({ concern: c });
  }
  const concern = await raiseConcern({
    pupilId: body.pupilId,
    tenantId: user.organisationId!,
    raisedById: user.id,
    type: body.type || "CONCERN",
    body: body.body,
    targetType: body.targetType,
    targetId: body.targetId,
  });
  return NextResponse.json({ concern });
}
