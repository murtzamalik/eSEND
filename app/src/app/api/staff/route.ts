import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { PROFESSIONAL_ROLES } from "@/lib/authz";

const ASSIGNABLE = ["SENCO", "TA", "TEACHER", "SCHOOL_ADMIN", "HEADTEACHER"] as const;
const SELECT = { id: true, name: true, email: true, role: true, accessExpiresAt: true, accessRevokedAt: true, passwordSetRequired: true } as const;

/**
 * School staff, plus outside professionals linked to this school (invited by it, or assigned to one
 * of its pupils), who can be made responsible for provision.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (!user.organisationId) {
    return NextResponse.json({ error: "NO_TENANT" }, { status: 400 });
  }

  const staff = await prisma.user.findMany({
    where: { organisationId: user.organisationId, role: { in: [...ASSIGNABLE] } },
    select: SELECT,
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  const pupilIds = (await prisma.pupil.findMany({ where: { tenantId: user.organisationId }, select: { id: true } })).map((p) => p.id);
  const assigned = pupilIds.length
    ? (await prisma.pupilAssignment.findMany({ where: { pupilId: { in: pupilIds }, active: true }, select: { userId: true } })).map((a) => a.userId)
    : [];
  const professionals = await prisma.user.findMany({
    where: {
      role: { in: PROFESSIONAL_ROLES },
      OR: [{ organisationId: user.organisationId }, { id: { in: [...new Set(assigned)] } }],
    },
    select: SELECT,
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });

  return NextResponse.json({ staff, professionals });
}
