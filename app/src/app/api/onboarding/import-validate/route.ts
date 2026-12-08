import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

/** M3: validate imported roster rows before activation. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!["SCHOOL_ADMIN", "SENCO", "SYSTEM_ADMIN"].includes(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body = await req.json();
  const rows = body.rows || [];
  const errors: Array<{ row: number; field: string; message: string }> = [];
  rows.forEach((r: Record<string, string>, i: number) => {
    if (!r.legalName) errors.push({ row: i, field: "legalName", message: "Required" });
    if (!r.dateOfBirth) errors.push({ row: i, field: "dateOfBirth", message: "Required" });
    if (r.dateOfBirth && Number.isNaN(Date.parse(r.dateOfBirth))) {
      errors.push({ row: i, field: "dateOfBirth", message: "Invalid date" });
    }
  });
  return NextResponse.json({
    ok: errors.length === 0,
    errors,
    canActivate: errors.length === 0,
    message: errors.length ? "Resolve import errors before activation" : "Ready to activate",
  });
}
