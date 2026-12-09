import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AuthzError, withAuthz } from "@/lib/authz";
import { applyRollover, planRollover } from "@/lib/year-rollover";

const ROLES = ["HEADTEACHER", "SCHOOL_ADMIN"];

/** Preview the new academic year: ?finalYear=Year 6 (the school's last year group). */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const finalYear = new URL(req.url).searchParams.get("finalYear") || "";
  if (!finalYear.trim()) return NextResponse.json({ error: "FINAL_YEAR_REQUIRED" }, { status: 400 });
  return NextResponse.json({ plan: await planRollover(user.organisationId, finalYear) });
}

/** Apply: { finalYear, endAssignments?: boolean, confirm: "ROLL OVER" }. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    if (b.confirm !== "ROLL OVER") throw new AuthzError("CONFIRMATION_REQUIRED", 400);
    if (typeof b.finalYear !== "string" || !b.finalYear.trim()) throw new AuthzError("FINAL_YEAR_REQUIRED", 400);
    return NextResponse.json(await applyRollover(user, b.finalYear, b.endAssignments === true));
  });
}
