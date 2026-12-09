import type { EhcpVersion, ProvisionItem } from "@prisma/client";
import type { ExtractedPlan, ExtractedProvision } from "./ehcp-extract";

export type ProvisionSnapshot = Pick<ExtractedProvision, "itemRef" | "section" | "wording" | "frequencyText" | "providedByText">;

export type ProvisionChange =
  | { kind: "added"; itemRef: string; to: ProvisionSnapshot }
  | { kind: "removed"; itemRef: string; from: ProvisionSnapshot }
  | { kind: "changed"; itemRef: string; from: ProvisionSnapshot; to: ProvisionSnapshot; fields: string[] };

const FIELDS = ["wording", "frequencyText", "providedByText"] as const;

/** Provision as it stands in a version: activated items if any, otherwise the extracted draft. */
export function provisionsOf(plan: Pick<EhcpVersion, "extractedJson">, items: ProvisionItem[]): ProvisionSnapshot[] {
  if (items.length) {
    return items.map((p) => ({
      itemRef: p.itemRef,
      section: p.section,
      wording: p.wordingAsIssued,
      frequencyText: p.frequencyText ?? undefined,
      providedByText: p.providedByText ?? undefined,
    }));
  }
  const x = plan.extractedJson as ExtractedPlan | null;
  return (x?.provisions || []).map((p) => ({ ...p }));
}

const norm = (s?: string | null) => (s || "").replace(/\s+/g, " ").trim();

/** Item-by-item difference in provision between two plan versions (J4). */
export function compareProvisions(from: ProvisionSnapshot[], to: ProvisionSnapshot[]): ProvisionChange[] {
  const a = new Map(from.map((p) => [p.itemRef, p]));
  const b = new Map(to.map((p) => [p.itemRef, p]));
  const out: ProvisionChange[] = [];
  for (const [ref, before] of a) {
    const after = b.get(ref);
    if (!after) out.push({ kind: "removed", itemRef: ref, from: before });
    else {
      const fields = FIELDS.filter((f) => norm(before[f]) !== norm(after[f]));
      if (fields.length) out.push({ kind: "changed", itemRef: ref, from: before, to: after, fields: [...fields] });
    }
  }
  for (const [ref, after] of b) if (!a.has(ref)) out.push({ kind: "added", itemRef: ref, to: after });
  return out.sort((x, y) => x.itemRef.localeCompare(y.itemRef));
}
