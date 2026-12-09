import type { Role } from "@prisma/client";
import { prisma } from "./db";

export const PLAN_SECTIONS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"] as const;
/** Default for school admins: health, social care, personal budget and advice (C, D, J, K). */
export const SCHOOL_ADMIN_DEFAULT = ["C", "D", "J", "K"];

export function cleanSections(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v.map((x) => String(x).trim().toUpperCase()))];
  return out.every((x) => (PLAN_SECTIONS as readonly string[]).includes(x)) ? out.sort() : null;
}

/** A3: sections hidden from this person: their own setting, or the school-admin default if none was set. */
export async function restrictedSectionsFor(user: { id: string; role: Role }) {
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { restrictedSections: true } });
  const own = cleanSections(row?.restrictedSections);
  if (own) return own;
  return user.role === "SCHOOL_ADMIN" ? SCHOOL_ADMIN_DEFAULT : [];
}
