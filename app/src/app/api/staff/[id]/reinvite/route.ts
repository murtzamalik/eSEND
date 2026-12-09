import { NextResponse } from "next/server";
import { getSessionUser, needsMfaEnrolment } from "@/lib/auth";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { createPasswordSetToken } from "@/lib/invites";

/** A fresh set-up link for someone who has not finished signing up, or has not set up MFA yet. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const target = await requireCanAdministerUser(user, (await ctx.params).id);
    if (!target.passwordSetRequired && !needsMfaEnrolment(target)) throw new AuthzError("ALREADY_ACTIVE", 409);
    if (target.accessRevokedAt) throw new AuthzError("ACCESS_REVOKED", 409);
    const invite = await createPasswordSetToken({ userId: target.id, createdById: user.id, purpose: target.passwordSetRequired ? "INVITE" : "RESET" });
    return NextResponse.json({ url: invite.url });
  });
}
