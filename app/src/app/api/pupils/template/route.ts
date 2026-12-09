import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { PUPIL_EXCEL_HEADERS } from "@/lib/pupils";
import { buildXlsx } from "@/lib/spreadsheet";

/**
 * Caller: import page downloadTemplate → GET /api/pupils/template.
 * Schema: Excel columns match PUPIL_EXCEL_HEADERS incl. assigneeEmails, parentEmails.
 * User: "arent visbile on TA, Teacher, second every student is being added in the same parent… complete flow"
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!canManagePupils(user.role)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const example = [
    {
      legalName: "Jamie Smith",
      preferredName: "Jamie",
      dateOfBirth: "2017-04-03",
      upn: "A123456789012",
      admissionNumber: "ADM-1001",
      sex: "M",
      yearGroup: "Year 4",
      tutorGroup: "4B",
      homeLanguage: "English",
      senStatus: "EHCP",
      startDate: "2024-09-01",
      assigneeEmails: "ta@school.test;teacher@school.test",
      parentEmails: "parent@home.test",
    },
    {
      legalName: "Aisha Khan",
      preferredName: "",
      dateOfBirth: "2016-11-12",
      upn: "B987654321098",
      admissionNumber: "ADM-1002",
      sex: "F",
      yearGroup: "Year 5",
      tutorGroup: "5A",
      homeLanguage: "Urdu",
      senStatus: "SEN_SUPPORT",
      startDate: "2023-09-01",
      assigneeEmails: "ta@school.test",
      parentEmails: "parent2@home.test",
    },
  ];

  const guide = [
    { field: "legalName", required: "YES", notes: "Full legal name as on school records" },
    { field: "preferredName", required: "NO", notes: "Name used day-to-day if different" },
    { field: "dateOfBirth", required: "YES", notes: "YYYY-MM-DD e.g. 2017-04-03" },
    { field: "upn", required: "NO", notes: "Unique Pupil Number — unique per school if provided" },
    { field: "admissionNumber", required: "NO", notes: "School admission / internal ID" },
    { field: "sex", required: "NO", notes: "M, F, U or X" },
    { field: "yearGroup", required: "NO", notes: "e.g. Year 4, Reception" },
    { field: "tutorGroup", required: "NO", notes: "Class / form group" },
    { field: "homeLanguage", required: "NO", notes: "Main language at home" },
    { field: "senStatus", required: "NO", notes: "NONE, SEN_SUPPORT or EHCP" },
    { field: "startDate", required: "NO", notes: "Date joined this school YYYY-MM-DD" },
    {
      field: "assigneeEmails",
      required: "NO",
      notes: "Staff emails who should SEE this pupil (TA/Teacher). Semicolon/comma. Creator always assigned.",
    },
    {
      field: "parentEmails",
      required: "NO",
      notes: "Parent emails for THIS pupil only. Different children = different emails unless shared parent.",
    },
  ];

  const headers = [...PUPIL_EXCEL_HEADERS];
  const buf = buildXlsx([
    {
      name: "Pupils",
      rows: [headers, ...example.map((r) => headers.map((h) => String((r as Record<string, string>)[h] ?? "")))],
    },
    {
      name: "Field guide",
      rows: [["field", "required", "notes"], ...guide.map((g) => [g.field, g.required, g.notes])],
    },
  ]);
  return new NextResponse(Buffer.from(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="eSEND-pupil-import-template.xlsx"',
    },
  });
}
