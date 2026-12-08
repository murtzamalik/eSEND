import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { assertPupilAccess } from "@/lib/permissions";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  await assertPupilAccess(user, body.pupilId);
  const obs = await prisma.observation.create({
    data: {
      pupilId: body.pupilId,
      tenantId: user.organisationId!,
      authorId: user.id,
      authorRole: user.role,
      body: body.body,
      audience: body.audience || "SENCO_ONLY",
      approvalStatus: "SUBMITTED",
      sensitiveReviewNeeded: Boolean(body.sensitive),
    },
  });
  return NextResponse.json({ observation: obs });
}
