import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { assertPupilAccess } from "@/lib/permissions";
import { linkParentsByEmail, setPupilAssignments, unlinkParent } from "@/lib/pupils";

/** Current assignees + parent links for a pupil. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await ctx.params;

  try {
    await assertPupilAccess(user, id);
  } catch (e) {
    const code = (e as Error & { code?: string }).code || "FORBIDDEN";
    return NextResponse.json({ error: code }, { status: code === "NOT_FOUND" ? 404 : 403 });
  }

  const [assignments, parents] = await Promise.all([
    prisma.pupilAssignment.findMany({
      where: { pupilId: id, active: true },
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
    }),
    prisma.parentPupilLink.findMany({
      where: { pupilId: id },
      include: { parentUser: { select: { id: true, name: true, email: true, role: true } } },
    }),
  ]);

  return NextResponse.json({
    assignees: assignments.map((a) => a.user),
    parents: parents.map((l) => ({
      id: l.parentUser.id,
      name: l.parentUser.name,
      email: l.parentUser.email,
      hasParentalResponsibility: l.hasParentalResponsibility,
    })),
  });
}

/** Replace staff assignments and/or add parent email links for this pupil only. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (!user.organisationId) {
    return NextResponse.json({ error: "NO_TENANT" }, { status: 400 });
  }

  const { id } = await ctx.params;
  try {
    await assertPupilAccess(user, id);
  } catch (e) {
    const code = (e as Error & { code?: string }).code || "FORBIDDEN";
    return NextResponse.json({ error: code }, { status: code === "NOT_FOUND" ? 404 : 403 });
  }

  const body = await req.json();
  const assigneeUserIds: string[] | undefined = Array.isArray(body.assigneeUserIds)
    ? body.assigneeUserIds
    : undefined;
  const parentEmails: string[] | undefined = Array.isArray(body.parentEmails)
    ? body.parentEmails
    : typeof body.parentEmails === "string"
      ? body.parentEmails.split(/[,;]+/).map((e: string) => e.trim()).filter(Boolean)
      : undefined;
  const unlinkParentUserId: string | undefined = body.unlinkParentUserId;

  try {
    if (assigneeUserIds) {
      await setPupilAssignments({
        pupilId: id,
        tenantId: user.organisationId,
        userIds: assigneeUserIds,
        actorId: user.id,
        actorRole: user.role,
      });
    }
    if (parentEmails?.length) {
      await linkParentsByEmail({
        pupilId: id,
        tenantId: user.organisationId,
        parentEmails,
        actorId: user.id,
        actorRole: user.role,
        replace: Boolean(body.replaceParents),
      });
    }
    if (unlinkParentUserId) {
      await unlinkParent({
        pupilId: id,
        parentUserId: unlinkParentUserId,
        tenantId: user.organisationId,
        actorId: user.id,
        actorRole: user.role,
      });
    }
  } catch (e) {
    const err = e as Error & { code?: string; message?: string };
    return NextResponse.json({ error: err.code || err.message }, { status: 400 });
  }

  const [assignments, parents] = await Promise.all([
    prisma.pupilAssignment.findMany({
      where: { pupilId: id, active: true },
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
    }),
    prisma.parentPupilLink.findMany({
      where: { pupilId: id },
      include: { parentUser: { select: { id: true, name: true, email: true } } },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    assignees: assignments.map((a) => a.user),
    parents: parents.map((l) => ({
      id: l.parentUser.id,
      name: l.parentUser.name,
      email: l.parentUser.email,
    })),
  });
}
