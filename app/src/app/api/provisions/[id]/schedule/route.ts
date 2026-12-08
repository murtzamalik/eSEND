import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { regenerateExpectedSessions } from "@/lib/sessions-engine";
import { addWeeks } from "date-fns";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { id } = await ctx.params;
  const body = await req.json();
  const item = await prisma.provisionItem.update({
    where: { id },
    data: {
      assigneeUserId: body.assigneeUserId,
      oversightUserId: user.id,
      scheduleJson: body.scheduleJson,
      scheduleEffective: body.effectiveDate ? new Date(body.effectiveDate) : new Date(),
      recordingFrequency: body.recordingFrequency || "per_session",
    },
  });
  const from = new Date();
  const to = addWeeks(from, 6);
  const gen = await regenerateExpectedSessions({ provisionItemId: id, from, to });
  return NextResponse.json({ item, expectedSessionsCreated: gen.created });
}
