import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { prisma } from "@/lib/db";

const ASSIGNABLE = ["SENCO", "TA", "TEACHER", "SCHOOL_ADMIN", "HEADTEACHER"] as const;

/** School staff that can be assigned to pupils. */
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
    where: {
      organisationId: user.organisationId,
      role: { in: [...ASSIGNABLE] },
    },
    select: { id: true, name: true, email: true, role: true, accessExpiresAt: true },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });

  return NextResponse.json({ staff });
}
