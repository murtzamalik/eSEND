import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AuthzError, withAuthz } from "@/lib/authz";
import { recordLaDecision } from "@/lib/review-decision";

/**
 * O8: the LA records whether the plan will be maintained, amended or ceased after a review.
 * Body: { decision: MAINTAIN|AMEND|CEASE, note?, letterDate? }.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    if (typeof body !== "object" || !body) throw new AuthzError("INVALID_REQUEST", 400);
    const pack = await recordLaDecision(user, String(id), body);
    return NextResponse.json({ pack });
  });
}
