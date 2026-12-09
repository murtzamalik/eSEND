import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, requireSchoolStaff, withAuthz } from "@/lib/authz";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "record");
    const ownerUserId = typeof body.ownerUserId === "string" && body.ownerUserId ? body.ownerUserId : user.id;
    if (ownerUserId !== user.id) await requireSchoolStaff(ownerUserId, pupil.tenantId);
    const dueDate = new Date(body.dueDate);
    if (Number.isNaN(dueDate.getTime())) throw new AuthzError("INVALID_DUE_DATE", 400);
    const action = await prisma.actionItem.create({
      data: {
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        gapRef: typeof body.gapRef === "string" ? body.gapRef : undefined,
        title: String(body.title || ""),
        ownerUserId,
        dueDate,
      },
    });
    return NextResponse.json({ action });
  });
}
