import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { canManagePupils } from "@/lib/rbac";
import { requireColleague, startCover } from "@/lib/staff";

/** Arrange cover for an absent member of staff (C8). Body: { coverUserId, from: "YYYY-MM-DD", until: "YYYY-MM-DD" }. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const absent = await requireCanAdministerUser(user, (await ctx.params).id);
    const b = await req.json().catch(() => ({}));
    const cover = await requireColleague(user, String(b.coverUserId || ""));
    const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00`) : null);
    const from = day(b.from) ?? new Date();
    const until = day(b.until);
    if (!until) throw new AuthzError("UNTIL_REQUIRED", 400);
    const result = await startCover(user, absent.id, cover.id, from, until);
    return NextResponse.json(result);
  });
}
