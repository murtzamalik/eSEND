import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { requirePlanAccess, withAuthz } from "@/lib/authz";
import { canImportPlan } from "@/lib/rbac";
import { correctExtraction, PlanChangeError } from "@/lib/plan-changes";
import { writeAudit } from "@/lib/audit";

/**
 * B5: correct what was read from the plan document before activation.
 * Body: { target: "provision"|"outcome", itemRef, field: "wording"|"frequency"|"provider"|"measure", value }.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canImportPlan(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const { plan } = await requirePlanAccess(user, (await ctx.params).id, "plan");
    const body = await req.json().catch(() => ({}));
    try {
      const result = await correctExtraction(plan.id, user.id, body);
      if (result.changed) {
        await writeAudit({
          tenantId: plan.tenantId,
          actorId: user.id,
          actorRole: user.role,
          action: "EXTRACTION_CORRECTED",
          entityType: "EhcpVersion",
          entityId: plan.id,
          before: { itemRef: body.itemRef, field: body.field, value: result.from },
          after: { itemRef: body.itemRef, field: body.field, value: result.to },
        });
      }
      return NextResponse.json({ extracted: result.plan.extractedJson, changed: result.changed });
    } catch (e) {
      if (e instanceof PlanChangeError) return NextResponse.json({ error: e.code }, { status: 400 });
      throw e;
    }
  });
}
