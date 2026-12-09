import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** The signed-in person's alerts, newest first, with the unread count. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const all = await prisma.notification.findMany({ where: { userId: user.id } });
  all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return NextResponse.json({ notifications: all.slice(0, 50), unread: all.filter((n) => !n.readAt).length });
}

/** Mark alerts read: { ids: string[] } or { all: true }. Only the person's own. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const ids = Array.isArray(b.ids) ? b.ids.filter((x: unknown) => typeof x === "string").slice(0, 200) : [];
  if (!b.all && !ids.length) return NextResponse.json({ error: "IDS_REQUIRED" }, { status: 400 });
  const { count } = await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null, ...(b.all ? {} : { id: { in: ids } }) },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ marked: count });
}
