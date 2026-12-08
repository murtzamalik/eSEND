import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { assertCanMutatePlan } from "@/lib/rbac";

/** INV-1 / ACC-07: any non-LA mutate attempt is refused and audited. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await ctx.params;
  try {
    assertCanMutatePlan(user.role);
  } catch {
    await writeAudit({
      tenantId: user.organisationId,
      actorId: user.id,
      actorRole: user.role,
      action: "PLAN_MUTATE_DENIED",
      entityType: "EhcpVersion",
      entityId: id,
      after: { refused: true },
    });
    return NextResponse.json({ error: "PLAN_AMEND_FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({
    error: "USE_AMENDMENT_ISSUE_ENDPOINT",
    hint: "Amendments must create a new version via /api/plans/amend",
  }, { status: 400 });
}
