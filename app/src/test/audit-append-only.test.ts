import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** K2: the app itself never changes or removes audit rows, and the database lock script exists. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) && !p.includes(`${join("src", "test")}`) ? [p] : [];
  });
}

describe("append-only audit (K2)", () => {
  it("has no code path that updates or deletes audit events", () => {
    const offenders = files(join(__dirname, "..")).filter((f) => /auditEvent\s*\.\s*(update|updateMany|delete|deleteMany|upsert)\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("ships a database trigger that refuses updates, deletes and truncation", () => {
    const sql = readFileSync(join(__dirname, "../../prisma/sql/audit-append-only.sql"), "utf8");
    for (const op of ["UPDATE", "DELETE", "TRUNCATE"]) expect(sql).toContain(`BEFORE ${op} ON "AuditEvent"`);
  });
});
