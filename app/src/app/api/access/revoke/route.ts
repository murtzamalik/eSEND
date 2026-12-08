import { NextResponse } from "next/server";
import { getSessionUser, revokeAllSessions } from "@/lib/auth";

export async function POST(req: Request) {
  const actor = await getSessionUser();
  if (!actor) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!["SCHOOL_ADMIN", "LA_ADMIN", "SYSTEM_ADMIN", "SENCO"].includes(actor.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { userId } = await req.json();
  await revokeAllSessions(userId, actor.id, actor.role);
  return NextResponse.json({ ok: true, immediate: true });
}
