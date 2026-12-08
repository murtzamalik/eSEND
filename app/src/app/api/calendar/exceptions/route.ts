import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { startOfDay } from "date-fns";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!["SCHOOL_ADMIN", "SENCO"].includes(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body = await req.json();
  const ex = await prisma.calendarException.create({
    data: {
      tenantId: user.organisationId!,
      date: startOfDay(new Date(body.date)),
      type: body.type,
      label: body.label,
      createdById: user.id,
    },
  });
  return NextResponse.json({ exception: ex });
}
