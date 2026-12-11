import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AuthzError, requirePupilAccess, withAuthz } from "@/lib/authz";
import { classAccess } from "@/lib/sensitivity";
import { viewerFor } from "@/lib/sensitivity-server";
import { isParentPool } from "@/lib/rbac";
import { readStored } from "@/lib/storage";
import { sha256 } from "@/lib/crypto";

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpeg: "image/jpeg",
};

/** Download a file. Same access as the pupil; hidden media is not served; the checksum is checked. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  return withAuthz(async () => {
    const a = await prisma.attachment.findUnique({ where: { id: String(id) } });
    if (!a || a.hiddenAt) throw new AuthzError("NOT_FOUND", 404);
    const pupil = await requirePupilAccess(user, a.pupilId, "read");
    if (classAccess(await viewerFor(user), a.sensitivity, { pupilTenantId: pupil.tenantId, authorId: a.uploadedById }) !== "full") throw new AuthzError("NOT_FOUND", 404);
    if (isParentPool(user.role) && a.kind === "REVIEW_CONTRIBUTION" && a.uploadedById !== user.id) throw new AuthzError("NOT_FOUND", 404);
    const bytes = await readStored(a.storageKey);
    if (sha256(bytes) !== a.checksum) throw new AuthzError("INTEGRITY_FAILURE", 500);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": MIME[a.fileType] ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename="${a.filename.replace(/[^A-Za-z0-9._ -]/g, "_")}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  });
}
