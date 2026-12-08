import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { compileSar } from "@/lib/trust";

export async function GET(_req: Request, ctx: { params: Promise<{ pupilId: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "DPO" && user.role !== "SENCO") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const { pupilId } = await ctx.params;
  const pack = await compileSar(pupilId);
  return NextResponse.json(pack);
}
