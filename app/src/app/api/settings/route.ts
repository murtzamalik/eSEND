import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, withAuthz } from "@/lib/authz";
import { SETTINGS, getSettings, saveSettings, validateSettings } from "@/lib/settings";
import { writeAudit } from "@/lib/audit";

/**
 * E8: the headteacher owns their school's settings; an LA manager (LA_ADMIN) can set them for schools in
 * their area. Others may read their own school's values. ?tenantId= for the LA.
 */
async function target(user: SessionUser, tenantId: string | null, write: boolean) {
  if (user.role === "LA_ADMIN" || user.role === "LA_USER") {
    const school = tenantId ? await prisma.organisation.findUnique({ where: { id: tenantId } }) : null;
    if (!school || school.laId !== user.organisationId) throw new AuthzError("FORBIDDEN", 403);
    if (write && user.role !== "LA_ADMIN") throw new AuthzError("FORBIDDEN", 403);
    return school.id;
  }
  if (!user.organisationId || (tenantId && tenantId !== user.organisationId)) throw new AuthzError("FORBIDDEN", 403);
  if (write && user.role !== "HEADTEACHER") throw new AuthzError("FORBIDDEN", 403);
  if (user.role === "PARENT" || user.role === "PUPIL" || user.role === "SYSTEM_ADMIN") throw new AuthzError("FORBIDDEN", 403);
  return user.organisationId;
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const tenantId = await target(user, new URL(req.url).searchParams.get("tenantId"), false);
    return NextResponse.json({ tenantId, values: await getSettings(tenantId), spec: SETTINGS });
  });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const tenantId = await target(user, new URL(req.url).searchParams.get("tenantId"), true);
    const { values, errors } = validateSettings(await req.json().catch(() => null));
    if (errors.length) return NextResponse.json({ error: "INVALID_SETTINGS", errors }, { status: 400 });
    const { before, after } = await saveSettings(tenantId, values, user.id);
    await writeAudit({ tenantId, actorId: user.id, actorRole: user.role, action: "SETTINGS_CHANGED", entityType: "SchoolSetting", entityId: tenantId, before, after });
    return NextResponse.json({ values: after });
  });
}
