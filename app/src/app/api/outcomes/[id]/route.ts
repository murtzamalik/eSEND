import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireOutcomeAccess, withAuthz } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";

const TEXT_FIELDS = ["baseline", "target", "measureMethod", "evidenceRequired"] as const;

/** Operational measures for a Section E outcome (C7). The plan's own outcome wording is never changed. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const { id } = await ctx.params;
    const { outcome: before, pupil } = await requireOutcomeAccess(user, id, "home");
    const body = await req.json().catch(() => ({}));
    const data: Record<string, string | Date | null> = {};
    for (const f of TEXT_FIELDS) {
      if (body[f] === undefined) continue;
      if (body[f] !== null && typeof body[f] !== "string") throw new AuthzError("INVALID_FIELD", 400);
      const v = typeof body[f] === "string" ? body[f].trim().slice(0, 2000) : null;
      data[f] = v || null;
    }
    if (body.reviewDate !== undefined) {
      if (!body.reviewDate) data.reviewDate = null;
      else {
        const d = new Date(body.reviewDate);
        if (Number.isNaN(d.getTime())) throw new AuthzError("INVALID_DATE", 400);
        data.reviewDate = d;
      }
    }
    const outcome = await prisma.outcome.update({ where: { id }, data });
    await writeAudit({
      tenantId: pupil.tenantId,
      actorId: user.id,
      actorRole: user.role,
      action: "OUTCOME_MEASURES_SET",
      entityType: "Outcome",
      entityId: id,
      before: Object.fromEntries(Object.keys(data).map((k) => [k, (before as Record<string, unknown>)[k] ?? null])),
      after: data,
    });
    return NextResponse.json({ outcome });
  });
}
