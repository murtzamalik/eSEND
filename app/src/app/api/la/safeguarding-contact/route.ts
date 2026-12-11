import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { FRONT_DOOR_SETTING, frontDoorEmail } from "@/lib/safeguarding";

/** R1: the LA admin sets the children's services front door (or MASH) email that safeguarding concerns are copied to. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "LA_ADMIN" || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return NextResponse.json({ email: await frontDoorEmail(user.organisationId) });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "LA_ADMIN" || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "INVALID_EMAIL" }, { status: 400 });
  const key = { organisationId_key: { organisationId: user.organisationId, key: FRONT_DOOR_SETTING } };
  if (email) {
    await prisma.orgSetting.upsert({ where: key, create: { organisationId: user.organisationId, key: FRONT_DOOR_SETTING, value: email, updatedById: user.id }, update: { value: email, updatedById: user.id } });
  } else {
    await prisma.orgSetting.deleteMany({ where: { organisationId: user.organisationId, key: FRONT_DOOR_SETTING } });
  }
  await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: "SAFEGUARDING_FRONT_DOOR_SET", entityType: "Organisation", entityId: user.organisationId, after: { set: Boolean(email) } });
  return NextResponse.json({ email: email || null });
}
