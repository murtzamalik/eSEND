import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { cleanText } from "@/lib/input";
import { addCalendarException, isExceptionType, removeCalendarException } from "@/lib/calendar";

const MANAGERS = ["SCHOOL_ADMIN", "SENCO", "HEADTEACHER"];

/** School calendar exceptions (C4) apply to the caller's own school only. */
async function manager(): Promise<SessionUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!MANAGERS.includes(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  if (!user.organisationId) return NextResponse.json({ error: "NO_TENANT" }, { status: 400 });
  return user;
}

function day(v: unknown) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const d = new Date(v.length === 10 ? `${v}T12:00:00` : v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function GET(req: Request) {
  const user = await manager();
  if (user instanceof NextResponse) return user;
  const q = new URL(req.url).searchParams;
  const from = day(q.get("from")) ?? new Date(new Date().getFullYear() - 1, 8, 1);
  const to = day(q.get("to")) ?? new Date(new Date().getFullYear() + 1, 7, 31);
  const exceptions = await prisma.calendarException.findMany({
    where: { tenantId: user.organisationId!, date: { gte: from, lte: to } },
    orderBy: { date: "asc" },
  });
  return NextResponse.json({ exceptions });
}

export async function POST(req: Request) {
  const user = await manager();
  if (user instanceof NextResponse) return user;
  const body = await req.json().catch(() => ({}));
  const date = day(body.date);
  if (!date) return NextResponse.json({ error: "INVALID_DATE" }, { status: 400 });
  if (!isExceptionType(body.type)) return NextResponse.json({ error: "INVALID_TYPE" }, { status: 400 });
  const label = body.label ? cleanText(body.label, 200) : undefined;
  if (label === null) return NextResponse.json({ error: "INVALID_LABEL" }, { status: 400 });
  const result = await addCalendarException({ tenantId: user.organisationId!, date, type: body.type, label, createdById: user.id });
  await writeAudit({
    tenantId: user.organisationId!,
    actorId: user.id,
    actorRole: user.role,
    action: "CALENDAR_EXCEPTION_ADDED",
    entityType: "CalendarException",
    entityId: result.exception.id,
    after: { date: result.exception.date, type: body.type, cancelledSessions: result.cancelledSessions },
  });
  return NextResponse.json(result);
}

export async function DELETE(req: Request) {
  const user = await manager();
  if (user instanceof NextResponse) return user;
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID_REQUIRED" }, { status: 400 });
  const result = await removeCalendarException(user.organisationId!, id);
  if (!result) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  await writeAudit({
    tenantId: user.organisationId!,
    actorId: user.id,
    actorRole: user.role,
    action: "CALENDAR_EXCEPTION_REMOVED",
    entityType: "CalendarException",
    entityId: id,
    before: { date: result.exception.date, type: result.exception.type },
    after: { restoredSessions: result.restoredSessions },
  });
  return NextResponse.json(result);
}
