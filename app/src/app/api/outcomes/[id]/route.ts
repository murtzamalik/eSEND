import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { id } = await ctx.params;
  const body = await req.json();
  const outcome = await prisma.outcome.update({
    where: { id },
    data: {
      baseline: body.baseline,
      target: body.target,
      measureMethod: body.measureMethod,
      evidenceRequired: body.evidenceRequired,
      reviewDate: body.reviewDate ? new Date(body.reviewDate) : undefined,
    },
  });
  return NextResponse.json({ outcome });
}
