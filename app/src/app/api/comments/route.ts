import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  const comment = await prisma.comment.create({
    data: {
      authorId: user.id,
      authorRole: user.role,
      body: body.body,
      audience: body.audience || "STAFF",
      targetType: body.targetType,
      targetId: body.targetId,
      pupilId: body.pupilId,
      tenantId: user.organisationId!,
      approvalStatus: ["PARENT", "PUPIL"].includes(user.role) ? "SUBMITTED" : "APPROVED",
    },
  });
  return NextResponse.json({ comment });
}
