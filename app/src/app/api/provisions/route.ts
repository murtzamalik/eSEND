import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { cleanText } from "@/lib/input";

/**
 * Add school-only provision (C5): support the school gives that is not in the EHCP. It is always
 * labelled as such and never changes compliance against the issued plan.
 * Body: { pupilId, wording, frequencyText?, providedByText? }.
 */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const b = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, b.pupilId, "home");
    const wording = cleanText(b.wording, 2000);
    if (!wording) throw new AuthzError("WORDING_REQUIRED", 400);
    const plan = await prisma.ehcpVersion.findFirst({ where: { pupilId: pupil.id, status: "CURRENT" } });
    if (!plan) throw new AuthzError("NO_CURRENT_PLAN", 400);
    const existing = await prisma.provisionItem.count({ where: { planVersionId: plan.id, isSchoolOnly: true } });
    const item = await prisma.provisionItem.create({
      data: {
        pupilId: pupil.id,
        planVersionId: plan.id,
        tenantId: pupil.tenantId,
        section: "SCHOOL",
        itemRef: `S-${String(existing + 1).padStart(3, "0")}`,
        wordingAsIssued: wording,
        frequencyText: cleanText(b.frequencyText, 300) ?? undefined,
        providedByText: cleanText(b.providedByText, 300) ?? undefined,
        isSchoolOnly: true,
        oversightUserId: user.id,
        recordingFrequency: "per_session",
      },
    });
    await writeAudit({
      tenantId: pupil.tenantId,
      actorId: user.id,
      actorRole: user.role,
      action: "SCHOOL_PROVISION_ADDED",
      entityType: "ProvisionItem",
      entityId: item.id,
      after: { itemRef: item.itemRef, wording },
    });
    return NextResponse.json({ item });
  });
}
