import { NextResponse } from "next/server";
import { notifyApprovers } from "@/lib/notify";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requirePupilAccess, withAuthz } from "@/lib/authz";
import { cleanAudience, cleanText } from "@/lib/input";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "record");
    const text = cleanText(body.body);
    if (!text) return NextResponse.json({ error: "BODY_REQUIRED" }, { status: 400 });
    const audience = cleanAudience(body.audience, "SENCO_ONLY");
    if (!audience) return NextResponse.json({ error: "BAD_AUDIENCE" }, { status: 400 });
    const obs = await prisma.observation.create({
      data: {
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        authorId: user.id,
        authorRole: user.role,
        body: text,
        audience,
        approvalStatus: "SUBMITTED",
        sensitiveReviewNeeded: Boolean(body.sensitive),
      },
    });
    await prisma.recordHistory.create({
      data: { observationId: obs.id, version: 1, snapshotJson: obs, editedById: user.id },
    });
    await notifyApprovers(pupil.tenantId, pupil.id);
    return NextResponse.json({ observation: obs });
  });
}
