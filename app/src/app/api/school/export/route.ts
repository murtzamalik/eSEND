import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { schoolBundle } from "@/lib/export-bundle";
import { writeAudit } from "@/lib/audit";

/** K11: the headteacher downloads everything the school holds, before the contract ends. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "HEADTEACHER" || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const { zip, manifest } = await schoolBundle(user.organisationId);
  await writeAudit({ tenantId: user.organisationId, actorId: user.id, actorRole: user.role, action: "SCHOOL_EXPORTED", entityType: "Organisation", entityId: user.organisationId, after: { files: Object.keys(manifest.files).length } });
  return new NextResponse(new Uint8Array(zip), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="school-export.zip"', "Cache-Control": "private, no-store" },
  });
}
