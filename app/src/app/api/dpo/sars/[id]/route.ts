import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { asJson, cleanRedactions, releasePack, sarDraft, type Redaction } from "@/lib/sar";
import { writeAudit } from "@/lib/audit";

async function load(user: SessionUser, id: string) {
  if (!["DPO", "HEADTEACHER"].includes(user.role)) throw new AuthzError("FORBIDDEN", 403);
  const request = await prisma.sarRequest.findUnique({ where: { id } });
  if (!request || request.tenantId !== user.organisationId) throw new AuthzError("NOT_FOUND", 404);
  await requirePupilAccess(user, request.pupilId, "home");
  return request;
}

/** The draft disclosure with suggested withholdings and the redactions chosen so far. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const request = await load(user, (await ctx.params).id);
    const draft = await sarDraft(request.pupilId);
    return NextResponse.json({ request, draft, redactions: (request.redactionsJson as Redaction[] | null) ?? [] });
  });
}

/** Save the redactions: { redactions: [{ type, id, reason }] }. Every withheld item needs a reason. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const request = await load(user, (await ctx.params).id);
    if (request.status !== "OPEN") throw new AuthzError("ALREADY_RELEASED", 409);
    const draft = await sarDraft(request.pupilId);
    const redactions = cleanRedactions((await req.json().catch(() => ({}))).redactions, draft.items);
    if (!redactions) throw new AuthzError("INVALID_REDACTIONS", 400);
    await prisma.sarRequest.update({ where: { id: request.id }, data: { redactionsJson: asJson(redactions) } });
    return NextResponse.json({ redactions });
  });
}

/** Release: returns the redacted pack to send, and closes the request. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const request = await load(user, (await ctx.params).id);
    if (request.status !== "OPEN") throw new AuthzError("ALREADY_RELEASED", 409);
    const redactions = (request.redactionsJson as Redaction[] | null) ?? [];
    const pack = releasePack(await sarDraft(request.pupilId), redactions);
    await prisma.sarRequest.update({ where: { id: request.id }, data: { status: "RELEASED", releasedAt: new Date(), releasedById: user.id } });
    await writeAudit({ tenantId: request.tenantId, actorId: user.id, actorRole: user.role, action: "SAR_RELEASED", entityType: "SarRequest", entityId: request.id, after: { records: pack.records.length, withheld: redactions.length } });
    return NextResponse.json({ pack });
  });
}
