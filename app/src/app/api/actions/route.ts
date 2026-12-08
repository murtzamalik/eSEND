import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  const action = await prisma.actionItem.create({
    data: {
      pupilId: body.pupilId,
      tenantId: user.organisationId!,
      gapRef: body.gapRef,
      title: body.title,
      ownerUserId: body.ownerUserId || user.id,
      dueDate: new Date(body.dueDate),
    },
  });
  return NextResponse.json({ action });
}
