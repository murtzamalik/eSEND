import { NextResponse } from "next/server";
import { restrictedSectionsFor } from "@/lib/sections";
import { getSessionUser } from "@/lib/auth";
import { requirePlanAccess, withAuthz } from "@/lib/authz";
import { readStored } from "@/lib/storage";
import { sha256 } from "@/lib/crypto";
import { writeAudit } from "@/lib/audit";

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
};

/** Download the original issued plan file, unchanged, after verifying its checksum (B3, B6). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const { id } = await ctx.params;
    const { plan, pupil } = await requirePlanAccess(user, id, "read");
    // Families see only the plan in force, never drafts awaiting activation.
    if ((user.role === "PARENT" || user.role === "PUPIL") && plan.status !== "CURRENT") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    // A3: the original file holds every section, so anyone with a section hidden gets the sections view instead.
    if ((await restrictedSectionsFor(user)).length) {
      return NextResponse.json({ error: "SECTION_RESTRICTED" }, { status: 403 });
    }
    if (!plan.originalFileKey || !plan.checksumSha256) {
      return NextResponse.json({ error: "NO_ORIGINAL" }, { status: 404 });
    }
    let bytes: Buffer;
    try {
      bytes = await readStored(plan.originalFileKey);
    } catch {
      return NextResponse.json({ error: "ORIGINAL_MISSING" }, { status: 404 });
    }
    if (sha256(bytes) !== plan.checksumSha256) {
      await writeAudit({
        tenantId: pupil.tenantId,
        actorId: user.id,
        actorRole: user.role,
        action: "PLAN_INTEGRITY_FAILURE",
        entityType: "EhcpVersion",
        entityId: plan.id,
      });
      return NextResponse.json({ error: "CHECKSUM_MISMATCH" }, { status: 409 });
    }
    await writeAudit({
      tenantId: pupil.tenantId,
      actorId: user.id,
      actorRole: user.role,
      action: "PLAN_ORIGINAL_VIEWED",
      entityType: "EhcpVersion",
      entityId: plan.id,
    });
    const ext = (plan.originalFileKey.split(".").pop() || "").toLowerCase();
    const name = `EHCP-v${plan.versionNumber}.${TYPES[ext] ? ext : "bin"}`;
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": TYPES[ext] || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "X-Checksum-Sha256": plan.checksumSha256,
      },
    });
  });
}
