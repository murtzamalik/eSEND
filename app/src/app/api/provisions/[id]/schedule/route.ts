import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { regenerateExpectedSessions } from "@/lib/sessions-engine";
import { addWeeks } from "date-fns";
import { z } from "zod";
import { AuthzError, requireProvisionAccess, requireSchoolStaff, withAuthz } from "@/lib/authz";

const scheduleSchema = z.object({
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  startHour: z.number().int().min(0).max(23),
  startMinute: z.number().int().min(0).max(59),
  durationMinutes: z.number().int().min(1).max(600),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const { id } = await ctx.params;
    const { pupil } = await requireProvisionAccess(user, id, "home");
    const body = await req.json().catch(() => ({}));
    const schedule = scheduleSchema.safeParse(body.scheduleJson);
    if (!schedule.success) throw new AuthzError("INVALID_SCHEDULE", 400);
    // Work can only be assigned to staff at the pupil's own school.
    const assigneeUserId = body.assigneeUserId ? String(body.assigneeUserId) : null;
    if (assigneeUserId) await requireSchoolStaff(assigneeUserId, pupil.tenantId);
    const item = await prisma.provisionItem.update({
      where: { id },
      data: {
        assigneeUserId,
        oversightUserId: user.id,
        scheduleJson: schedule.data,
        scheduleEffective: body.effectiveDate ? new Date(body.effectiveDate) : new Date(),
        recordingFrequency: body.recordingFrequency === "as_needed" ? "as_needed" : "per_session",
      },
    });
    const from = new Date();
    const to = addWeeks(from, 6);
    const gen = await regenerateExpectedSessions({ provisionItemId: id, from, to });
    return NextResponse.json({ item, expectedSessionsCreated: gen.created });
  });
}
