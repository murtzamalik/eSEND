import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, withAuthz } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";

const SCHOOL_STAFF = ["SENCO", "HEADTEACHER", "TEACHER", "TA", "SCHOOL_ADMIN", "DPO"];

/**
 * R1/R5: the headteacher names the school's designated safeguarding leads (and deputies). Safeguarding
 * concerns route to them and only they read restricted safeguarding content. { dsl: true | false }
 * Only school staff at the headteacher's own school; while none is named, the headteacher acts as lead.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "HEADTEACHER" || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const id = (await ctx.params).id;
    const target = typeof id === "string" && id ? await prisma.user.findUnique({ where: { id } }) : null;
    if (!target || target.organisationId !== user.organisationId || !SCHOOL_STAFF.includes(target.role)) throw new AuthzError("NOT_FOUND", 404);
    const b = await req.json().catch(() => ({}));
    if (typeof b.dsl !== "boolean") throw new AuthzError("INVALID_REQUEST", 400);
    if (b.dsl && target.accessRevokedAt) throw new AuthzError("ACCESS_ENDED", 400);
    await prisma.user.update({ where: { id: target.id }, data: { designatedSafeguardingLead: b.dsl } });
    await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: b.dsl ? "DSL_NAMED" : "DSL_REMOVED", entityType: "User", entityId: target.id });
    return NextResponse.json({ dsl: b.dsl });
  });
}
