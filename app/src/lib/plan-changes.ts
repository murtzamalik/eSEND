import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import type { ExtractedPlan } from "./ehcp-extract";

/**
 * One change in an LA amendment (J1). Provision items can have their wording, frequency or provider
 * changed, be removed, or be added; outcomes can have their wording changed or be added/removed.
 */
export type PlanChange = {
  target: "provision" | "outcome";
  op: "change" | "add" | "remove";
  itemRef?: string;
  field?: "wording" | "frequency" | "provider";
  newValue?: string;
  section?: string;
  frequency?: string;
  provider?: string;
};

export type ResolvedChange = PlanChange & { fieldRef: string; previousValue: string | null };

const FIELDS = ["wording", "frequency", "provider"] as const;
const clean = (v: unknown, max = 4000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export class PlanChangeError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/** Check changes against the plan version they apply to, filling in what each one replaces. */
export async function resolveChanges(versionId: string, raw: unknown): Promise<ResolvedChange[]> {
  if (!Array.isArray(raw) || raw.length === 0) throw new PlanChangeError("NO_CHANGES");
  if (raw.length > 200) throw new PlanChangeError("TOO_MANY_CHANGES");
  const [provisions, outcomes] = await Promise.all([
    prisma.provisionItem.findMany({ where: { planVersionId: versionId } }),
    prisma.outcome.findMany({ where: { planVersionId: versionId } }),
  ]);
  const out: ResolvedChange[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const target = r?.target === "outcome" ? "outcome" : r?.target === "provision" ? "provision" : null;
    const op = ["change", "add", "remove"].includes(String(r?.op)) ? (r.op as PlanChange["op"]) : null;
    if (!target || !op) throw new PlanChangeError("INVALID_CHANGE");
    if (op === "add") {
      const wording = clean(r.newValue);
      if (!wording) throw new PlanChangeError("WORDING_REQUIRED");
      const section = target === "provision" ? clean(r.section, 10).toUpperCase() || "F" : "E";
      out.push({ target, op, newValue: wording, section, frequency: clean(r.frequency, 300) || undefined, provider: clean(r.provider, 300) || undefined, fieldRef: `${target}:new`, previousValue: null });
      continue;
    }
    const ref = clean(r.itemRef, 40);
    const item = target === "provision" ? provisions.find((p) => p.itemRef === ref) : outcomes.find((o) => o.itemRef === ref);
    if (!item) throw new PlanChangeError("UNKNOWN_ITEM");
    if (target === "provision" && (item as { isSchoolOnly?: boolean }).isSchoolOnly) throw new PlanChangeError("SCHOOL_ONLY_ITEM");
    if (op === "remove") {
      out.push({ target, op, itemRef: ref, fieldRef: `${ref}.remove`, previousValue: "wordingAsIssued" in item ? item.wordingAsIssued : (item as { wording: string }).wording });
      continue;
    }
    const field = FIELDS.includes(r.field as (typeof FIELDS)[number]) ? (r.field as PlanChange["field"]) : null;
    if (!field || (target === "outcome" && field !== "wording")) throw new PlanChangeError("INVALID_FIELD");
    const newValue = clean(r.newValue);
    if (!newValue && field === "wording") throw new PlanChangeError("WORDING_REQUIRED");
    const previous =
      target === "outcome"
        ? (item as { wording: string }).wording
        : field === "wording"
          ? (item as { wordingAsIssued: string }).wordingAsIssued
          : field === "frequency"
            ? (item as { frequencyText: string | null }).frequencyText
            : (item as { providedByText: string | null }).providedByText;
    out.push({ target, op, itemRef: ref, field, newValue, fieldRef: `${ref}.${field}`, previousValue: previous ?? null });
  }
  return out;
}

/** Next free reference in a section, e.g. F-004 after F-001..F-003. */
export function nextRef(prefix: string, existing: string[]) {
  const nums = existing.filter((r) => r.startsWith(`${prefix}-`)).map((r) => Number(r.slice(prefix.length + 1)) || 0);
  return `${prefix}-${String(Math.max(0, ...nums) + 1).padStart(3, "0")}`;
}

type Correction = { target: "provision" | "outcome"; itemRef: string; field: string; from: string | null; to: string; byId: string; at: string };
export type CorrectedPlan = ExtractedPlan & { corrections?: Correction[] };

/**
 * B5: before activation, the school (or LA) can correct what was read from the plan document. The
 * correction is recorded beside the extraction and the version is marked as differing from the original.
 */
export async function correctExtraction(planId: string, actorId: string, input: Record<string, unknown>) {
  const plan = await prisma.ehcpVersion.findUniqueOrThrow({ where: { id: planId } });
  if (plan.status !== "AWAITING_ACTIVATION") throw new PlanChangeError("NOT_AWAITING_ACTIVATION");
  const x = (plan.extractedJson ?? { provisions: [], outcomes: [], flags: [] }) as CorrectedPlan;
  const target = input.target === "outcome" ? "outcome" : "provision";
  const ref = clean(input.itemRef, 40);
  const to = clean(input.value);
  const fieldMap: Record<string, string> =
    target === "provision" ? { wording: "wording", frequency: "frequencyText", provider: "providedByText" } : { wording: "wording", measure: "measureMethod" };
  const key = fieldMap[String(input.field)];
  if (!key) throw new PlanChangeError("INVALID_FIELD");
  if (!to && key === "wording") throw new PlanChangeError("WORDING_REQUIRED");
  const list = (target === "provision" ? x.provisions : x.outcomes) as unknown as Record<string, string | undefined>[];
  const item = list.find((i) => i.itemRef === ref);
  if (!item) throw new PlanChangeError("UNKNOWN_ITEM");
  const from = item[key] ?? null;
  if (from === to) return { plan, changed: false };
  item[key] = to;
  x.corrections = [...(x.corrections ?? []), { target, itemRef: ref, field: String(input.field), from, to, byId: actorId, at: new Date().toISOString() }];
  const updated = await prisma.ehcpVersion.update({
    where: { id: plan.id },
    data: { extractedJson: x as unknown as Prisma.InputJsonValue, differsFromOriginal: true },
  });
  return { plan: updated, changed: true, from, to };
}

/** Refs on a version that were corrected from the extraction (B5) or amended by the LA (J2). */
export async function itemMarkers(versionId: string, extracted: unknown) {
  const amendments = await prisma.planAmendment.findMany({ where: { planVersionId: versionId } });
  const amended: Record<string, { at: string; reason: string }> = {};
  for (const a of amendments) {
    const ref = a.fieldRef.split(".")[0];
    amended[ref] = { at: a.stampedAt.toISOString(), reason: a.reason };
  }
  const corrected = new Set(((extracted as CorrectedPlan | null)?.corrections ?? []).map((c) => c.itemRef));
  return { amended, corrected: [...corrected] };
}
