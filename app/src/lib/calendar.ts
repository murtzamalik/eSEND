import { addDays, startOfDay } from "date-fns";
import { prisma } from "./db";

export const EXCEPTION_TYPES = ["INSET", "BANK_HOLIDAY", "SCHOOL_CLOSURE", "TRIP", "EXAMS", "OTHER"] as const;
export type ExceptionType = (typeof EXCEPTION_TYPES)[number];

export function isExceptionType(v: unknown): v is ExceptionType {
  return typeof v === "string" && (EXCEPTION_TYPES as readonly string[]).includes(v);
}

/** Sessions on this school day that nobody has logged yet. */
async function unloggedOn(tenantId: string, day: Date, status: "NO_RECORD" | "CANCELLED") {
  const sessions = await prisma.expectedSession.findMany({
    where: { tenantId, status, startsAt: { gte: day, lt: addDays(day, 1) } },
  });
  if (!sessions.length) return sessions;
  const logged = await prisma.deliveryRecord.findMany({
    where: { expectedSessionId: { in: sessions.map((s) => s.id) } },
    select: { expectedSessionId: true },
  });
  const done = new Set(logged.map((d) => d.expectedSessionId));
  return sessions.filter((s) => !done.has(s.id));
}

/**
 * Record an INSET day, trip or closure (C4). Sessions already generated for that day that
 * nobody logged become CANCELLED, so they no longer show as gaps; logged sessions are left alone.
 */
export async function addCalendarException(p: { tenantId: string; date: Date; type: ExceptionType; label?: string; createdById: string }) {
  const day = startOfDay(p.date);
  const exception = await prisma.calendarException.upsert({
    where: { tenantId_date_type: { tenantId: p.tenantId, date: day, type: p.type } },
    create: { tenantId: p.tenantId, date: day, type: p.type, label: p.label, createdById: p.createdById },
    update: { label: p.label },
  });
  const sessions = await unloggedOn(p.tenantId, day, "NO_RECORD");
  if (sessions.length) {
    await prisma.expectedSession.updateMany({
      where: { id: { in: sessions.map((s) => s.id) }, status: "NO_RECORD" },
      data: { status: "CANCELLED", exceptionLabel: p.type },
    });
  }
  return { exception, cancelledSessions: sessions.length };
}

/** Remove an exception; sessions it cancelled (and nobody logged) become expected again. */
export async function removeCalendarException(tenantId: string, id: string) {
  const ex = await prisma.calendarException.findUnique({ where: { id } });
  if (!ex || ex.tenantId !== tenantId) return null;
  await prisma.calendarException.delete({ where: { id } });
  const others = await prisma.calendarException.findMany({ where: { tenantId, date: ex.date } });
  if (others.length) return { exception: ex, restoredSessions: 0 };
  const sessions = (await unloggedOn(tenantId, startOfDay(ex.date), "CANCELLED")).filter((s) => s.exceptionLabel === ex.type);
  if (sessions.length) {
    await prisma.expectedSession.updateMany({
      where: { id: { in: sessions.map((s) => s.id) } },
      data: { status: "NO_RECORD", exceptionLabel: null },
    });
  }
  return { exception: ex, restoredSessions: sessions.length };
}
