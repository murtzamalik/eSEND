import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, requireSchoolStaff, withAuthz } from "@/lib/authz";
import { cleanText } from "@/lib/input";

/** Open and recent actions for a pupil (staff only). */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const pupil = await requirePupilAccess(user, new URL(req.url).searchParams.get("pupilId") || "", "record");
    const actions = await prisma.actionItem.findMany({ where: { pupilId: pupil.id }, orderBy: { dueDate: "asc" } });
    return NextResponse.json({ actions });
  });
}

/** Create an action, optionally from a no-record gap (F2): gapRef is that expected session's id. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const pupil = await requirePupilAccess(user, body.pupilId, "record");
    const title = cleanText(body.title, 300);
    if (!title) throw new AuthzError("TITLE_REQUIRED", 400);
    const ownerUserId = typeof body.ownerUserId === "string" && body.ownerUserId ? body.ownerUserId : user.id;
    if (ownerUserId !== user.id) await requireSchoolStaff(ownerUserId, pupil.tenantId);
    const dueDate = new Date(body.dueDate);
    if (Number.isNaN(dueDate.getTime())) throw new AuthzError("INVALID_DUE_DATE", 400);
    let gapRef: string | undefined;
    if (body.gapRef) {
      const gap = await prisma.expectedSession.findUnique({ where: { id: String(body.gapRef) } });
      if (!gap || gap.pupilId !== pupil.id) throw new AuthzError("INVALID_GAP", 400);
      gapRef = gap.id;
    }
    const action = await prisma.actionItem.create({
      data: { pupilId: pupil.id, tenantId: pupil.tenantId, gapRef, title, ownerUserId, dueDate },
    });
    return NextResponse.json({ action });
  });
}

/** Close or reopen an action, or escalate it to the headteacher (F3). */
export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const body = await req.json().catch(() => ({}));
    const action = typeof body.id === "string" ? await prisma.actionItem.findUnique({ where: { id: body.id } }) : null;
    if (!action) throw new AuthzError("NOT_FOUND", 404);
    await requirePupilAccess(user, action.pupilId, "record");
    const data: { status?: string; escalated?: boolean } = {};
    if (body.status !== undefined) {
      if (!["OPEN", "DONE"].includes(body.status)) throw new AuthzError("INVALID_STATUS", 400);
      data.status = body.status;
    }
    if (body.escalated !== undefined) data.escalated = Boolean(body.escalated);
    if (!Object.keys(data).length) throw new AuthzError("NOTHING_TO_CHANGE", 400);
    const updated = await prisma.actionItem.update({ where: { id: action.id }, data });
    return NextResponse.json({ action: updated });
  });
}
