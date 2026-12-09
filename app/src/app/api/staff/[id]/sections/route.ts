import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requireCanAdministerUser, withAuthz } from "@/lib/authz";
import { cleanSections } from "@/lib/sections";
import { writeAudit } from "@/lib/audit";

/** A3: choose which plan sections a member of staff cannot see. { sections: ["C","D"] }; null resets to the default. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "HEADTEACHER" && user.role !== "SCHOOL_ADMIN") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const target = await requireCanAdministerUser(user, (await ctx.params).id);
    const b = await req.json().catch(() => ({}));
    const sections = b.sections === null ? null : cleanSections(b.sections);
    if (b.sections !== null && !sections) throw new AuthzError("INVALID_SECTIONS", 400);
    await prisma.user.update({ where: { id: target.id }, data: { restrictedSections: sections === null ? Prisma.DbNull : (sections as Prisma.InputJsonValue) } });
    await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: "SECTION_ACCESS_SET", entityType: "User", entityId: target.id, before: { sections: target.restrictedSections ?? null }, after: { sections } });
    return NextResponse.json({ sections });
  });
}
