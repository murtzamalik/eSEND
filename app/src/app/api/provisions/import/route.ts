import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AuthzError, withAuthz } from "@/lib/authz";
import { buildXlsx, readSpreadsheet, SpreadsheetError } from "@/lib/spreadsheet";
import { PROVISION_COLUMNS, importProvisionTimetables } from "@/lib/provision-import";

/** M3: download the template. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO") return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const xlsx = buildXlsx([{ name: "provision", rows: [PROVISION_COLUMNS, ["A123456789012", "F-001", "ta@school.example", "Mon, Wed", "09:30", "30"]] }]);
  return new NextResponse(new Uint8Array(xlsx), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="provision-timetables-template.xlsx"' },
  });
}

/** Upload (multipart: file, dryRun "true" to check only). Nothing is saved unless every row is valid. */
export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (user.role !== "SENCO" || !user.organisationId) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  return withAuthz(async () => {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new AuthzError("FILE_REQUIRED", 400);
    try {
      const rows = await readSpreadsheet(file.name, Buffer.from(await file.arrayBuffer()), "provision");
      return NextResponse.json(await importProvisionTimetables(user, rows, form!.get("dryRun") === "true"));
    } catch (e) {
      if (e instanceof SpreadsheetError) return NextResponse.json({ error: e.code, message: e.message }, { status: 400 });
      throw e;
    }
  });
}
