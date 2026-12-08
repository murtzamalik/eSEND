import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createReport, addAddendum } from "@/lib/reports";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  if (body.addendumTo) {
    const ad = await addAddendum(body.addendumTo, user.id, body.body);
    return NextResponse.json({ addendum: ad });
  }
  try {
    const report = await createReport({
      pupilId: body.pupilId,
      tenantId: user.organisationId!,
      authorId: user.id,
      authorRole: user.role,
      frequency: body.frequency,
      periodStart: new Date(body.periodStart),
      periodEnd: new Date(body.periodEnd),
      body: body.body,
      audience: body.audience || "SENCO_ONLY",
      reasonOverride: body.reasonOverride,
    });
    return NextResponse.json({ report });
  } catch (e) {
    const err = e as Error & { code?: string; reportId?: string };
    return NextResponse.json({ error: err.code || err.message, reportId: err.reportId }, { status: 400 });
  }
}
