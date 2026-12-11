import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";

const SCHOOL_STAFF = ["SENCO", "HEADTEACHER", "TEACHER", "TA", "SCHOOL_ADMIN", "DPO"];

/**
 * R1/R5: the headteacher names the school's designated safeguarding leads (and deputies). Safeguarding
 * concerns route to them and only they read restricted safeguarding content. { dsl: true | false }
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "HEADTEACHER") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const target = await requireCanAdministerUser(user, (await ctx.params).id);
    const b = await req.json().catch(() => ({}));
    if (typeof b.dsl !== "boolean") throw new AuthzError("INVALID_REQUEST", 400);
    if (b.dsl && (!SCHOOL_STAFF.includes(target.role) || target.accessRevokedAt)) throw new AuthzError("NOT_SCHOOL_STAFF", 400);
    await prisma.user.update({ where: { id: target.id }, data: { designatedSafeguardingLead: b.dsl } });
    await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: b.dsl ? "DSL_NAMED" : "DSL_REMOVED", entityType: "User", entityId: target.id });
    return NextResponse.json({ dsl: b.dsl });
  });
}
