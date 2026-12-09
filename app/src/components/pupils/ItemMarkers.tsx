import { Badge } from "@/components/ui/primitives";

export type Markers = { amended?: { at: string; reason: string } | null; corrected?: boolean };

/** J2 / B5: shows that a plan item was amended by the LA, or that the school corrected the extracted copy. */
export function ItemMarkers({ amended, corrected }: Markers) {
  if (!amended && !corrected) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {amended && (
        <span title={`Reason: ${amended.reason}`}>
          <Badge tone="info">Amended {new Date(amended.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</Badge>
        </span>
      )}
      {corrected && (
        <span title="The wording here was corrected from what was read from the plan document. The original document is unchanged.">
          <Badge tone="warn">Corrected copy</Badge>
        </span>
      )}
    </span>
  );
}
