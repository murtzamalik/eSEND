import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { startOfDay } from "date-fns";

/** School calendar exceptions apply to the caller's own school only. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!["SCHOOL_ADMIN", "SENCO"].includes(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (!user.organisationId) return NextResponse.json({ error: "NO_TENANT" }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const date = new Date(body.date);
  if (Number.isNaN(date.getTime())) return NextResponse.json({ error: "INVALID_DATE" }, { status: 400 });
  const ex = await prisma.calendarException.create({
    data: {
      tenantId: user.organisationId,
      date: startOfDay(date),
      type: String(body.type || ""),
      label: typeof body.label === "string" ? body.label : undefined,
      createdById: user.id,
    },
  });
  return NextResponse.json({ exception: ex });
}
