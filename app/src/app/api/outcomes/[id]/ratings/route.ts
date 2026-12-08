import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await ctx.params;
  const body = await req.json();
  if (!body.evidenceRef) return NextResponse.json({ error: "EVIDENCE_REQUIRED" }, { status: 400 });
  const status = user.role === "SENCO" ? "APPROVED" : "SUBMITTED";
  const rating = await prisma.outcomeRating.create({
    data: {
      outcomeId: id,
      rating: body.rating,
      evidenceRef: body.evidenceRef,
      proposedById: user.id,
      status,
      approvedById: user.role === "SENCO" ? user.id : null,
    },
  });
  return NextResponse.json({ rating });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const body = await req.json();
  const rating = await prisma.outcomeRating.update({
    where: { id: body.ratingId },
    data: { status: "APPROVED", approvedById: user.id },
  });
  return NextResponse.json({ rating });
}
