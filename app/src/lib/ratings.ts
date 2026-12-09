import type { Role } from "@prisma/client";

/**
 * G2: the progress scale for an outcome. Stored as the code; shown as the label.
 * Placeholder scale until the school or product owner confirms its own wording.
 */
export const RATINGS = [
  ["NO_PROGRESS", "No progress yet"],
  ["SOME_PROGRESS", "Some progress"],
  ["ON_TRACK", "On track"],
  ["ACHIEVED", "Achieved"],
] as const;

export type RatingCode = (typeof RATINGS)[number][0];

export function isRating(code: unknown): code is RatingCode {
  return typeof code === "string" && RATINGS.some(([c]) => c === code);
}

/** Plain label for a stored rating; older free-text values are shown tidied up. */
export function ratingLabel(code: string): string {
  return RATINGS.find(([c]) => c === code)?.[1] ?? code.replace(/_/g, " ").toLowerCase();
}

export const MAX_EVIDENCE = 1000;

/**
 * Who sees the "Rate progress" form. School admin and DPO are left out: they do not work with
 * the child's learning (A7). The server still checks "record" access for every rating.
 */
export function mayRateOnScreen(role: Role): boolean {
  return !["SCHOOL_ADMIN", "DPO", "PARENT", "PUPIL", "LA_USER", "LA_ADMIN", "SYSTEM_ADMIN"].includes(role);
}
