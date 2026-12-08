import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const pref = await prisma.notificationPreference.findUnique({ where: { userId: user.id } });
  return NextResponse.json({ preferences: pref?.json || { approval: true, overdue: true, review: true, planVersion: true } });
}

export async function PUT(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const json = await req.json();
  const pref = await prisma.notificationPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, json },
    update: { json },
  });
  return NextResponse.json({ preferences: pref.json });
}
