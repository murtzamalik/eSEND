import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { bulkCreatePupils, PUPIL_EXCEL_HEADERS, validatePupilInput } from "@/lib/pupils";

function sheetToRows(buf: Buffer): Record<string, unknown>[] {
  const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === "pupils") || wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  return json
    .map((row) => {
      const out: Record<string, unknown> = {};
      for (const h of PUPIL_EXCEL_HEADERS) {
        const key = Object.keys(row).find((k) => k.trim().toLowerCase() === h.toLowerCase()) || h;
        let v = row[key];
        if (v instanceof Date) v = v.toISOString().slice(0, 10);
        out[h] = v;
      }
      return out;
    })
    .filter((r) => Object.values(r).some((v) => String(v || "").trim()));
}

/** Validate (dryRun=1) or commit bulk pupil Excel import. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  if (!user.organisationId) {
    return NextResponse.json({ error: "NO_TENANT" }, { status: 400 });
  }

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dryRun") === "1" || url.searchParams.get("dryRun") === "true";

  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return NextResponse.json({ error: "FILE_REQUIRED" }, { status: 400 });

  const name = file.name.toLowerCase();
  if (!name.endsWith(".xlsx") && !name.endsWith(".xls") && !name.endsWith(".csv")) {
    return NextResponse.json(
      { error: "UNSUPPORTED_FILE", message: "Upload .xlsx, .xls or .csv" },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  let rows: Record<string, unknown>[] = [];
  try {
    rows = sheetToRows(bytes);
  } catch {
    return NextResponse.json({ error: "PARSE_FAILED", message: "Could not read spreadsheet" }, { status: 400 });
  }

  if (dryRun) {
    const errors = [];
    const preview = [];
    for (let i = 0; i < rows.length; i++) {
      const { data, errors: rowErrors } = validatePupilInput(rows[i], i + 2);
      errors.push(...rowErrors);
      if (data) {
        preview.push({
          row: i + 2,
          ...data,
          dateOfBirth: new Date(data.dateOfBirth).toISOString().slice(0, 10),
        });
      }
    }
    return NextResponse.json({
      ok: errors.length === 0,
      dryRun: true,
      rowCount: rows.length,
      preview,
      errors,
      message: errors.length ? "Fix errors before importing" : `Ready to import ${rows.length} pupil(s)`,
    });
  }

  const result = await bulkCreatePupils({
    tenantId: user.organisationId,
    actorId: user.id,
    actorRole: user.role,
    rows,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, errors: result.errors, message: "Import blocked — fix validation errors" },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    createdCount: result.created.length,
    pupils: result.created.map((p) => ({
      id: p.id,
      legalName: p.legalName,
      upn: p.upn,
      yearGroup: p.yearGroup,
    })),
  });
}
