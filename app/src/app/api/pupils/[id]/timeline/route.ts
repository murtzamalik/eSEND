import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { requirePupilAccess, withAuthz } from "@/lib/authz";
import { buildTimeline, TIMELINE_TYPES, timelineCsv, type TimelineType } from "@/lib/timeline";
import { writeAudit } from "@/lib/audit";

function date(v: string | null, endOfDay = false) {
  if (!v) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Provision-to-evidence timeline with filters (G1); ?format=csv exports it for a meeting (G4). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  return withAuthz(async () => {
    const { id } = await ctx.params;
    const pupil = await requirePupilAccess(user, id, "read");
    const q = new URL(req.url).searchParams;
    const types = (q.get("types") || "")
      .split(",")
      .filter((t): t is TimelineType => (TIMELINE_TYPES as readonly string[]).includes(t));
    const items = await buildTimeline(user, pupil.id, {
      from: date(q.get("from")),
      to: date(q.get("to"), true),
      types,
      provisionItemId: q.get("provision") || undefined,
      outcomeId: q.get("outcome") || undefined,
      authorId: q.get("author") || undefined,
    });
    if (q.get("format") === "csv") {
      await writeAudit({
        tenantId: pupil.tenantId,
        actorId: user.id,
        actorRole: user.role,
        action: "TIMELINE_EXPORT",
        entityType: "Pupil",
        entityId: pupil.id,
        after: { count: items.length },
      });
      return new NextResponse(timelineCsv(items), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="timeline-${pupil.id}.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    return NextResponse.json({ items });
  });
}
