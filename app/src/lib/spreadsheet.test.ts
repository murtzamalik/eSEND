import { describe, expect, it } from "vitest";
import { buildXlsx, parseCsv, readSpreadsheet, rowsToObjects, SpreadsheetError } from "./spreadsheet";

describe("spreadsheet I/O", () => {
  it("writes an .xlsx that reads back, choosing the named sheet", async () => {
    const bytes = Buffer.from(
      buildXlsx([
        { name: "Field guide", rows: [["field"], ["x"]] },
        { name: "Pupils", rows: [["legalName", "upn"], ["Jamie <Smith> & co", "A123"]] },
      ])
    );
    const rows = await readSpreadsheet("t.xlsx", bytes, "pupils");
    expect(rowsToObjects(rows)).toEqual([{ legalName: "Jamie <Smith> & co", upn: "A123" }]);
  });

  it("parses CSV with quotes, commas, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });

  it("header text cannot pollute Object.prototype", () => {
    const [o] = rowsToObjects([["__proto__", "constructor"], ['{"polluted":true}', "x"]]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(o)).toEqual(["__proto__", "constructor"]);
  });

  it("refuses .xls and oversize files with clear codes", async () => {
    await expect(readSpreadsheet("old.xls", Buffer.from("x"))).rejects.toMatchObject({ code: "UNSUPPORTED_FILE" });
    await expect(readSpreadsheet("big.csv", Buffer.alloc(6 * 1024 * 1024))).rejects.toBeInstanceOf(SpreadsheetError);
    await expect(readSpreadsheet("bad.xlsx", Buffer.from("not a zip"))).rejects.toMatchObject({ code: "PARSE_FAILED" });
  });
});
