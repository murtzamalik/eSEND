import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, withAuthz } from "@/lib/authz";
import { cleanText } from "@/lib/input";
import { createPasswordSetToken, unusablePasswordHash } from "@/lib/invites";
import { writeAudit } from "@/lib/audit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A school's first account can only be a school role; LA amend rights are never handed out here (A1). */
const FIRST_ROLES: Record<string, string[]> = { SCHOOL: ["HEADTEACHER", "SENCO", "SCHOOL_ADMIN"], LA: ["LA_ADMIN"] };

/** A1: platform operators list tenants. No pupil data is returned. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SYSTEM_ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const orgs = await prisma.organisation.findMany({ select: { id: true, name: true, type: true, laId: true, createdAt: true } });
  return NextResponse.json({ organisations: orgs.filter((o) => o.type === "SCHOOL" || o.type === "LA") });
}

/**
 * Create a school (linked to its LA) or an LA, with its first administrator invited by a one-time link.
 * { type: "SCHOOL"|"LA", name, laId? (required for a school), admin: { name, email, role } }
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SYSTEM_ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const type = b.type === "LA" ? "LA" : b.type === "SCHOOL" ? "SCHOOL" : null;
    const name = cleanText(b.name, 200);
    if (!type || !name) throw new AuthzError("TYPE_AND_NAME_REQUIRED", 400);
    let laId: string | null = null;
    if (type === "SCHOOL") {
      const la = await prisma.organisation.findUnique({ where: { id: String(b.laId || "") } });
      if (!la || la.type !== "LA") throw new AuthzError("LA_REQUIRED", 400);
      laId = la.id;
    }
    const admin = b.admin ?? {};
    const email = String(admin.email || "").trim().toLowerCase();
    const adminName = cleanText(admin.name, 120);
    if (!adminName || !EMAIL.test(email)) throw new AuthzError("ADMIN_REQUIRED", 400);
    if (!FIRST_ROLES[type].includes(admin.role)) throw new AuthzError("INVALID_ADMIN_ROLE", 400);
    if (await prisma.user.findUnique({ where: { email } })) throw new AuthzError("EMAIL_IN_USE", 409);

    const org = await prisma.organisation.create({ data: { name, type, laId } });
    const first = await prisma.user.create({
      data: {
        email,
        name: adminName,
        role: admin.role,
        organisationId: org.id,
        passwordHash: await unusablePasswordHash(),
        passwordSetRequired: true,
        mfaEnabled: true,
        identityPool: "professional",
      },
    });
    const invite = await createPasswordSetToken({ userId: first.id, createdById: user.id });
    await writeAudit({ tenantId: org.id, actorId: user.id, actorRole: user.role, action: "TENANT_CREATED", entityType: "Organisation", entityId: org.id, after: { type, laId, adminRole: admin.role } });
    return NextResponse.json({ organisation: org, inviteUrl: invite.url });
  });
}
