import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { issueAmendment } from "@/lib/plan-vault";
import { requirePupilAccess, withAuthz } from "@/lib/authz";
import { canAmendPlan } from "@/lib/rbac";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canAmendPlan(user.role)) return NextResponse.json({ error: "PLAN_AMEND_FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    // LA users may only amend plans for pupils at schools in their own area.
    const pupil = await requirePupilAccess(user, body.pupilId, "plan");
    try {
      const result = await issueAmendment({
        pupilId: pupil.id,
        actorId: user.id,
        actorRole: user.role,
        organisationName: body.organisationName,
        reason: body.reason,
        effectiveDate: new Date(body.effectiveDate),
        authorityRef: body.authorityRef,
        changes: Array.isArray(body.changes) ? body.changes : [],
        draftOnly: body.draftOnly,
      });
      return NextResponse.json({ result });
    } catch (e) {
      const err = e as Error & { code?: string };
      return NextResponse.json({ error: err.code || err.message }, { status: 403 });
    }
  });
}
