import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, withAuthz } from "@/lib/authz";
import { cleanText } from "@/lib/input";
import { writeAudit } from "@/lib/audit";

const DP_ROLES = ["DPO", "HEADTEACHER"];
const RISKS = ["LOW", "MEDIUM", "HIGH"];
const day = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : undefined);

/** K8: the school's breach log. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!DP_ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const breaches = await prisma.breachIncident.findMany({ where: { tenantId: user.organisationId } });
  breaches.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());
  return NextResponse.json({ breaches });
}

/** Log a suspected breach: { summary, detectedAt?, risk?, dataInvolved?, peopleAffected? }. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!DP_ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const summary = cleanText(b.summary, 2000);
    if (!summary) throw new AuthzError("SUMMARY_REQUIRED", 400);
    const breach = await prisma.breachIncident.create({
      data: {
        tenantId: user.organisationId!,
        summary,
        detectedAt: day(b.detectedAt) ?? new Date(),
        status: "OPEN",
        risk: RISKS.includes(b.risk) ? b.risk : null,
        dataInvolved: cleanText(b.dataInvolved, 1000) || null,
        peopleAffected: Number.isInteger(b.peopleAffected) && b.peopleAffected >= 0 ? b.peopleAffected : null,
        createdById: user.id,
        logJson: [{ at: new Date().toISOString(), by: user.id, note: "Logged" }],
      },
    });
    await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: "BREACH_OPENED", entityType: "BreachIncident", entityId: breach.id });
    return NextResponse.json({ breach });
  });
}

/**
 * Update: { id, risk?, dataInvolved?, peopleAffected?, contained?: true, icoDecision?: "REPORT"|"NOT_REPORT",
 * icoReason?, reportedToIcoAt?, peopleToldAt?, close?: true, note? }. Closing needs the ICO decision and reason.
 */
export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!DP_ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const breach = await prisma.breachIncident.findUnique({ where: { id: String(b.id || "") } });
    if (!breach || breach.tenantId !== user.organisationId) throw new AuthzError("NOT_FOUND", 404);
    if (breach.status === "CLOSED") throw new AuthzError("CLOSED", 409);
    const data: Record<string, unknown> = {};
    if (RISKS.includes(b.risk)) data.risk = b.risk;
    if (typeof b.dataInvolved === "string") data.dataInvolved = cleanText(b.dataInvolved, 1000);
    if (Number.isInteger(b.peopleAffected) && b.peopleAffected >= 0) data.peopleAffected = b.peopleAffected;
    if (b.contained === true && !breach.containedAt) {
      data.containedAt = new Date();
      data.status = "CONTAINED";
    }
    if (b.icoDecision === "REPORT" || b.icoDecision === "NOT_REPORT") data.icoDecision = b.icoDecision;
    if (typeof b.icoReason === "string") data.icoReason = cleanText(b.icoReason, 2000);
    if (day(b.reportedToIcoAt)) data.reportedToIcoAt = day(b.reportedToIcoAt);
    if (day(b.peopleToldAt)) data.peopleToldAt = day(b.peopleToldAt);
    const merged = { ...breach, ...data };
    if (b.close === true) {
      if (!merged.icoDecision || !merged.icoReason) throw new AuthzError("ICO_DECISION_REQUIRED", 400);
      if (merged.icoDecision === "REPORT" && !merged.reportedToIcoAt) throw new AuthzError("ICO_REPORT_DATE_REQUIRED", 400);
      data.status = "CLOSED";
      data.closedAt = new Date();
    }
    const log = Array.isArray(breach.logJson) ? (breach.logJson as unknown[]) : [];
    data.logJson = [...log, { at: new Date().toISOString(), by: user.id, note: cleanText(b.note, 500) || Object.keys(data).join(", ") }];
    const updated = await prisma.breachIncident.update({ where: { id: breach.id }, data });
    await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: "BREACH_UPDATED", entityType: "BreachIncident", entityId: breach.id, after: { status: updated.status } });
    return NextResponse.json({ breach: updated });
  });
}
