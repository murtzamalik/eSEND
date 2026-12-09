import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePlanAccess, withAuthz } from "@/lib/authz";
import { compareProvisions, provisionsOf } from "@/lib/plan-compare";

/** Compare provision between two versions of the same pupil's plan (J4). */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const url = new URL(req.url);
    const { plan: from } = await requirePlanAccess(user, url.searchParams.get("from") || "", "read");
    const { plan: to } = await requirePlanAccess(user, url.searchParams.get("to") || "", "read");
    if (from.pupilId !== to.pupilId) throw new AuthzError("DIFFERENT_PUPILS", 400);
    if ((user.role === "PARENT" || user.role === "PUPIL") && (from.status === "AWAITING_ACTIVATION" || to.status === "AWAITING_ACTIVATION")) {
      throw new AuthzError("FORBIDDEN", 403);
    }
    const [a, b, amendments] = await Promise.all([
      prisma.provisionItem.findMany({ where: { planVersionId: from.id } }),
      prisma.provisionItem.findMany({ where: { planVersionId: to.id } }),
      prisma.planAmendment.findMany({ where: { planVersionId: to.id } }),
    ]);
    return NextResponse.json({
      from: { id: from.id, versionNumber: from.versionNumber, status: from.status },
      to: { id: to.id, versionNumber: to.versionNumber, status: to.status, reasonForChange: to.reasonForChange },
      changes: compareProvisions(provisionsOf(from, a), provisionsOf(to, b)),
      amendments: amendments.map((m) => ({
        fieldRef: m.fieldRef,
        previousValue: m.previousValue,
        newValue: m.newValue,
        reason: m.reason,
        effectiveDate: m.effectiveDate,
        stampedAt: m.stampedAt,
        stampedByRole: m.stampedByRole,
        organisationName: m.organisationName,
      })),
    });
  });
}
