import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { canManagePupils } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";

async function guard(ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) throw new AuthzError("UNAUTHENTICATED", 401);
  if (!canManagePupils(user.role)) throw new AuthzError("FORBIDDEN", 403);
  const pupil = await requirePupilAccess(user, (await ctx.params).id, "home");
  return { user, pupil };
}

/** A10: the pupil's second school, if any, and the schools that could be chosen. Home school leaders only. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withAuthz(async () => {
    const { pupil } = await guard(ctx);
    const links = await prisma.dualRegistration.findMany({ where: { pupilId: pupil.id, endedAt: null } });
    const schools = await prisma.organisation.findMany({ where: { type: "SCHOOL" }, select: { id: true, name: true } });
    return NextResponse.json({
      links: links.map((l) => ({ ...l, schoolName: schools.find((s) => s.id === l.otherTenantId)?.name ?? "Unknown school" })),
      schools: schools.filter((s) => s.id !== pupil.tenantId),
    });
  });
}

/** Register or update: { otherTenantId, secondSchoolMay: "READ" | "RECORD", label? }. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withAuthz(async () => {
    const { user, pupil } = await guard(ctx);
    const b = await req.json().catch(() => ({}));
    const other = await prisma.organisation.findUnique({ where: { id: String(b.otherTenantId || "") } });
    if (!other || other.type !== "SCHOOL" || other.id === pupil.tenantId) throw new AuthzError("INVALID_SCHOOL", 400);
    const may = b.secondSchoolMay === "RECORD" ? "RECORD" : "READ";
    const existing = await prisma.dualRegistration.findFirst({ where: { pupilId: pupil.id, otherTenantId: other.id, endedAt: null } });
    const link = existing
      ? await prisma.dualRegistration.update({ where: { id: existing.id }, data: { secondSchoolMay: may } })
      : await prisma.dualRegistration.create({
          data: { pupilId: pupil.id, otherTenantId: other.id, secondSchoolMay: may, label: typeof b.label === "string" ? b.label.slice(0, 120) : null, createdById: user.id },
        });
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: existing ? "DUAL_REGISTRATION_CHANGED" : "DUAL_REGISTRATION_ADDED", entityType: "DualRegistration", entityId: link.id, after: { otherTenantId: other.id, secondSchoolMay: may } });
    return NextResponse.json({ link });
  });
}

/** End a dual registration: ?linkId= */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withAuthz(async () => {
    const { user, pupil } = await guard(ctx);
    const link = await prisma.dualRegistration.findUnique({ where: { id: new URL(req.url).searchParams.get("linkId") || "" } });
    if (!link || link.pupilId !== pupil.id || link.endedAt) throw new AuthzError("NOT_FOUND", 404);
    await prisma.dualRegistration.update({ where: { id: link.id }, data: { endedAt: new Date() } });
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "DUAL_REGISTRATION_ENDED", entityType: "DualRegistration", entityId: link.id });
    return NextResponse.json({ ok: true });
  });
}
