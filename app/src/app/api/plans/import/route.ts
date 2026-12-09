import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { importPlan } from "@/lib/plan-vault";
import { PlanFileError } from "@/lib/ehcp-extract";
import { requirePupilAccess, withAuthz } from "@/lib/authz";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const form = await req.formData();
    const pupilId = String(form.get("pupilId") || "");
    const file = form.get("file") as File | null;
    if (!pupilId || !file) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
    // The plan belongs to the pupil's home school, never to the uploader's organisation.
    const pupil = await requirePupilAccess(user, pupilId, "plan");
    const bytes = Buffer.from(await file.arrayBuffer());
    try {
      const result = await importPlan({
        pupilId: pupil.id,
        tenantId: pupil.tenantId,
        actorId: user.id,
        actorRole: user.role,
        filename: file.name,
        bytes,
      });
      return NextResponse.json(result);
    } catch (e) {
      if (e instanceof PlanFileError) {
        return NextResponse.json({ error: e.code, message: e.message }, { status: 400 });
      }
      const err = e as Error & { code?: string };
      return NextResponse.json({ error: err.code || err.message }, { status: err.code === "FORBIDDEN" ? 403 : 400 });
    }
  });
}
