import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { pupilBundle } from "@/lib/export-bundle";
import { writeAudit } from "@/lib/audit";

/** K10: the home school's SENCo or headteacher downloads the full record to send to the next setting. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  return withAuthz(async () => {
    if (!["SENCO", "HEADTEACHER"].includes(user.role)) throw new AuthzError("FORBIDDEN", 403);
    const pupil = await requirePupilAccess(user, id, "home");
    const { zip, manifest } = await pupilBundle(pupil.id);
    await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "RECORD_TRANSFER_EXPORTED", entityType: "Pupil", entityId: pupil.id, after: { format: manifest.format, files: Object.keys(manifest.files).length } });
    return new NextResponse(new Uint8Array(zip), {
      headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="pupil-record-transfer.zip"', "Cache-Control": "private, no-store" },
    });
  });
}
