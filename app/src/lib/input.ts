import type { Audience } from "@prisma/client";

const AUDIENCES: readonly Audience[] = ["STAFF", "SENCO_ONLY", "PARENT", "LA", "HEALTH", "SOCIAL_CARE"];
export const MAX_NOTE_LENGTH = 5000;

/** Trimmed free text, or null when empty or over the limit. */
export function cleanText(v: unknown, max = MAX_NOTE_LENGTH): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t && t.length <= max ? t : null;
}

/** A known audience (CUSTOM needs a recipient list, so it is not accepted here), the fallback when unset, or null. */
export function cleanAudience(v: unknown, fallback: Audience): Audience | null {
  if (v === undefined || v === null || v === "") return fallback;
  return AUDIENCES.includes(v as Audience) ? (v as Audience) : null;
}
