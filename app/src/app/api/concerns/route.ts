import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { raiseConcern, escalateConcern } from "@/lib/trust";
import { requireConcernAccess, requirePupilAccess, withAuthz } from "@/lib/authz";

const CONCERN_TYPES = ["CONCERN", "DISPUTE", "DISAGREEMENT", "SAFEGUARDING_ROUTE"] as const;

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    if (body.escalateId) {
      // Escalation places a legal hold: home-school leaders only.
      await requireConcernAccess(user, body.escalateId, "home");
      const c = await escalateConcern(body.escalateId, user.id, user.role);
      return NextResponse.json({ concern: c });
    }
    const pupil = await requirePupilAccess(user, body.pupilId, "read");
    const type = CONCERN_TYPES.includes(body.type) ? body.type : "CONCERN";
    const concern = await raiseConcern({
      pupilId: pupil.id,
      tenantId: pupil.tenantId,
      raisedById: user.id,
      type,
      body: String(body.body || ""),
      targetType: body.targetType,
      targetId: body.targetId,
    });
    return NextResponse.json({ concern });
  });
}
