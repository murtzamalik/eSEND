import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ALERT_KINDS, DEFAULT_PREFERENCES, type AlertKind } from "@/lib/notify";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const pref = await prisma.notificationPreference.findUnique({ where: { userId: user.id } });
  return NextResponse.json({ preferences: { ...DEFAULT_PREFERENCES, ...((pref?.json as object) ?? {}) }, labels: ALERT_KINDS });
}

/** Turn alert kinds on or off (L2). Only known kinds with true/false are kept. */
export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const json: Record<string, boolean> = { ...DEFAULT_PREFERENCES };
  for (const k of Object.keys(ALERT_KINDS) as AlertKind[]) if (typeof body?.[k] === "boolean") json[k] = body[k];
  const pref = await prisma.notificationPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, json },
    update: { json },
  });
  return NextResponse.json({ preferences: pref.json });
}
