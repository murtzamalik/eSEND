"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Result = { ok: boolean; missingColumns: string[]; results: { row: number; ok: boolean; errors: string[] }[]; saved: number };

/** M3: timetable many provision items from a spreadsheet, checked before saving. */
export function ProvisionImport() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function send(dryRun: boolean) {
    setError(null);
    const fd = new FormData();
    fd.append("file", file!);
    fd.append("dryRun", String(dryRun));
    const r = await fetch("/api/provisions/import", { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setError(d.message ?? String(d.error ?? r.status));
    setResult(d);
  }
  return (
    <div id="provision">
    <Card className="space-y-3 p-4 text-sm">
      <h2 className="font-display text-lg font-semibold">Timetable provision from a spreadsheet</h2>
      <p className="text-[var(--ink-muted)]">
        <a className="underline" href="/api/provisions/import">Download the template</a>. One row per provision item: the pupil&apos;s UPN, the provision ref from the plan, who delivers it, the days, start time and minutes. Items that already have a timetable are changed on the pupil page.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }} />
        <Button size="sm" variant="secondary" disabled={!file} onClick={() => void send(true)}>
          Check
        </Button>
        <Button size="sm" disabled={!file || !result?.ok || result.saved > 0} onClick={() => void send(false)}>
          Save
        </Button>
      </div>
      {error && <p className="text-red-700">{error}</p>}
      {result && (
        <div className="space-y-1">
          {result.missingColumns.length > 0 && <p className="text-red-700">Missing columns: {result.missingColumns.join(", ")}</p>}
          {result.saved > 0 ? (
            <p>Saved {result.saved} timetables. Sessions have been created for the next six weeks.</p>
          ) : (
            <p>{result.ok ? `All ${result.results.length} rows are ready to save.` : "Fix the rows below, then check again. Nothing has been saved."}</p>
          )}
          <ul>
            {result.results.filter((r) => !r.ok).map((r) => (
              <li key={r.row} className="text-red-700">
                Row {r.row}: {r.errors.join("; ")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
    </div>
  );
}
