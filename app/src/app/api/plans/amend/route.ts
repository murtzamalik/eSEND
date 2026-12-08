import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { issueAmendment } from "@/lib/plan-vault";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  try {
    const result = await issueAmendment({
      pupilId: body.pupilId,
      actorId: user.id,
      actorRole: user.role,
      organisationName: body.organisationName,
      reason: body.reason,
      effectiveDate: new Date(body.effectiveDate),
      authorityRef: body.authorityRef,
      changes: body.changes,
      draftOnly: body.draftOnly,
    });
    return NextResponse.json({ result });
  } catch (e) {
    const err = e as Error & { code?: string };
    return NextResponse.json({ error: err.code || err.message }, { status: 403 });
  }
}
