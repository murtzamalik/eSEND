import { strToU8, zipSync } from "fflate";
import readXlsxFile from "read-excel-file/node";

/**
 * Spreadsheet I/O without the unmaintained npm `xlsx` (SheetJS) package, which has unfixed
 * prototype-pollution and ReDoS advisories. Reading uses read-excel-file (.xlsx); CSV is parsed
 * here; writing builds a minimal .xlsx with inline strings.
 */
export type Cell = string | number | boolean | Date | null;
export type SheetRows = Cell[][];

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

export class SpreadsheetError extends Error {
  constructor(public code: "UNSUPPORTED_FILE" | "PARSE_FAILED" | "TOO_LARGE" | "TOO_MANY_ROWS", message: string) {
    super(message);
  }
}

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF/LF, optional UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Read the named sheet (case-insensitive) or the first one, as raw rows. */
export async function readSpreadsheet(filename: string, bytes: Buffer, preferredSheet?: string): Promise<SheetRows> {
  if (bytes.length > MAX_IMPORT_BYTES) throw new SpreadsheetError("TOO_LARGE", "File is larger than 5 MB");
  const name = filename.toLowerCase();
  let rows: SheetRows;
  if (name.endsWith(".csv")) {
    rows = parseCsv(bytes.toString("utf8"));
  } else if (name.endsWith(".xlsx")) {
    try {
      const sheets = await readXlsxFile(bytes);
      const pick =
        sheets.find((s) => preferredSheet && s.sheet.toLowerCase() === preferredSheet.toLowerCase()) || sheets[0];
      rows = (pick?.data || []) as SheetRows;
    } catch {
      throw new SpreadsheetError("PARSE_FAILED", "Could not read spreadsheet");
    }
  } else {
    throw new SpreadsheetError("UNSUPPORTED_FILE", "Upload .xlsx or .csv (save older .xls files as .xlsx first)");
  }
  if (rows.length > MAX_IMPORT_ROWS + 1) {
    throw new SpreadsheetError("TOO_MANY_ROWS", `At most ${MAX_IMPORT_ROWS} rows per import`);
  }
  return rows;
}

/** First row is headers; returns one object per non-blank row keyed by header. */
export function rowsToObjects(rows: SheetRows): Record<string, Cell>[] {
  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => String(h ?? "").trim());
  return body
    .filter((r) => r.some((c) => c !== null && String(c).trim() !== ""))
    .map((r) => {
      // Null-prototype object: header text from an upload can never reach Object.prototype.
      const o = Object.create(null) as Record<string, Cell>;
      keys.forEach((k, i) => {
        if (k) o[k] = r[i] ?? null;
      });
      return o;
    });
}

function xmlEscape(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function colName(i: number) {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Build a minimal .xlsx (all cells as inline text, header row bold-free) from named sheets. */
export function buildXlsx(sheets: Array<{ name: string; rows: string[][] }>): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const sheetEntries = sheets.map((s, i) => ({ ...s, id: i + 1 }));
  files["[Content_Types].xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      sheetEntries
        .map(
          (s) =>
            `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
        )
        .join("") +
      `</Types>`
  );
  files["_rels/.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`
  );
  files["xl/workbook.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
      sheetEntries.map((s) => `<sheet name="${xmlEscape(s.name)}" sheetId="${s.id}" r:id="rId${s.id}"/>`).join("") +
      `</sheets></workbook>`
  );
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      sheetEntries
        .map(
          (s) =>
            `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`
        )
        .join("") +
      `</Relationships>`
  );
  for (const s of sheetEntries) {
    const rowsXml = s.rows
      .map(
        (r, ri) =>
          `<row r="${ri + 1}">` +
          r
            .map(
              (v, ci) =>
                `<c r="${colName(ci)}${ri + 1}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(v ?? "")}</t></is></c>`
            )
            .join("") +
          `</row>`
      )
      .join("");
    files[`xl/worksheets/sheet${s.id}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`
    );
  }
  return zipSync(files);
}
