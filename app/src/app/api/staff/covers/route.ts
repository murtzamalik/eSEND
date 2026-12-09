import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canManagePupils } from "@/lib/rbac";
import { endCover } from "@/lib/staff";

/** Current and upcoming cover at the caller's school. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const covers = await prisma.coverArrangement.findMany({ where: { tenantId: user.organisationId, endedAt: null } });
  return NextResponse.json({ covers });
}

/** End a cover arrangement early. ?id= */
export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role) || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") || "";
  const cover = await prisma.coverArrangement.findUnique({ where: { id } });
  if (!cover || cover.tenantId !== user.organisationId) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  await endCover(cover.id, user.id);
  return NextResponse.json({ ok: true });
}
