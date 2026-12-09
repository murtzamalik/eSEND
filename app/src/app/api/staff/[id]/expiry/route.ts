import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";

/**
 * Set or clear the date a temporary or cover account stops working (A6).
 * Login and every session check already refuse an account past its expiry.
 * Body: { expiresAt: "YYYY-MM-DD" | ISO string | null }.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const target = await requireCanAdministerUser(user, (await ctx.params).id);
    const body = await req.json().catch(() => ({}));
    let expiresAt: Date | null = null;
    if (body.expiresAt !== null && body.expiresAt !== undefined && body.expiresAt !== "") {
      const v = String(body.expiresAt);
      expiresAt = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T23:59:59` : v);
      if (Number.isNaN(expiresAt.getTime())) throw new AuthzError("INVALID_DATE", 400);
    }
    await prisma.user.update({ where: { id: target.id }, data: { accessExpiresAt: expiresAt } });
    if (expiresAt && expiresAt <= new Date()) {
      await prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await writeAudit({
      tenantId: target.organisationId ?? user.organisationId ?? undefined,
      actorId: user.id,
      actorRole: user.role,
      action: "ACCESS_EXPIRY_SET",
      entityType: "User",
      entityId: target.id,
      before: { accessExpiresAt: target.accessExpiresAt },
      after: { accessExpiresAt: expiresAt },
    });
    return NextResponse.json({ ok: true, accessExpiresAt: expiresAt });
  });
}
