import { NextResponse } from "next/server";
import { getSessionUser, revokeAllSessions } from "@/lib/auth";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { canManagePupils } from "@/lib/rbac";
import { reassignWork, requireColleague } from "@/lib/staff";

/** Move a leaver's provision and pupils to someone else, and optionally end their access now (C8, A11). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const leaver = await requireCanAdministerUser(user, (await ctx.params).id);
    const b = await req.json().catch(() => ({}));
    const to = await requireColleague(user, String(b.toUserId || ""));
    if (to.id === leaver.id) throw new AuthzError("INVALID_TARGET", 400);
    const result = await reassignWork(user, leaver.id, to.id);
    if (b.revoke === true) await revokeAllSessions(leaver.id, user.id, user.role, user.organisationId);
    return NextResponse.json({ ...result, revoked: b.revoke === true });
  });
}
