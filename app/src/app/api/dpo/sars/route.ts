import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { cleanText } from "@/lib/input";
import { sarDueDate } from "@/lib/sar";
import { writeAudit } from "@/lib/audit";

const DP_ROLES = ["DPO", "HEADTEACHER"];

/** K3: subject access requests at the caller's school. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!DP_ROLES.includes(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const requests = await prisma.sarRequest.findMany({ where: { tenantId: user.organisationId } });
  const pupils = await prisma.pupil.findMany({ where: { tenantId: user.organisationId }, select: { id: true, legalName: true } });
  requests.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
  return NextResponse.json({ requests: requests.map((r) => ({ ...r, pupilName: pupils.find((p) => p.id === r.pupilId)?.legalName ?? "" })), pupils });
}

/** Log a new request: { pupilId, requesterName, requesterRelationship?, receivedAt: "YYYY-MM-DD" }. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!DP_ROLES.includes(user.role)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, b.pupilId, "home");
    const requesterName = cleanText(b.requesterName, 200);
    if (!requesterName) throw new AuthzError("REQUESTER_REQUIRED", 400);
    const receivedAt = typeof b.receivedAt === "string" && !Number.isNaN(Date.parse(b.receivedAt)) ? new Date(b.receivedAt) : new Date();
    if (receivedAt > new Date()) throw new AuthzError("FUTURE_DATE", 400);
    const request = await prisma.sarRequest.create({
      data: {
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        requesterName,
        requesterRelationship: cleanText(b.requesterRelationship, 100) || null,
        receivedAt,
        dueAt: sarDueDate(receivedAt),
        status: "OPEN",
        createdById: user.id,
      },
    });
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "SAR_LOGGED", entityType: "SarRequest", entityId: request.id });
    return NextResponse.json({ request });
  });
}
