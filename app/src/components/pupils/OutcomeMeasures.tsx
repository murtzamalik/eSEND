"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui/primitives";
import { ItemMarkers, type Markers } from "./ItemMarkers";

export type OutcomeRow = {
  id: string;
  itemRef: string | null;
  wording: string;
  baseline: string | null;
  target: string | null;
  measureMethod: string | null;
  evidenceRequired: string | null;
  reviewDate: string | null;
  markers?: Markers;
};
const FIELDS: [keyof OutcomeRow, string][] = [
  ["baseline", "Baseline"],
  ["target", "Target"],
  ["measureMethod", "How it is measured"],
  ["evidenceRequired", "Evidence needed"],
];
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

/** Section E outcomes with the school's operational measures (C7); the outcome wording stays as issued. */
export function OutcomeMeasures({ outcomes, canEdit }: { outcomes: OutcomeRow[]; canEdit: boolean }) {
  if (!outcomes.length) return null;
  return (
    <section>
      <h2 className="mb-3 font-display text-lg font-semibold">Outcomes</h2>
      <ul className="space-y-3">
        {outcomes.map((o) => (
          <li key={o.id}>
            <Outcome o={o} canEdit={canEdit} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Outcome({ o, canEdit }: { o: OutcomeRow; canEdit: boolean }) {
  const [row, setRow] = useState(o);
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    const res = await fetch(`/api/outcomes/${o.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseline: row.baseline,
        target: row.target,
        measureMethod: row.measureMethod,
        evidenceRequired: row.evidenceRequired,
        reviewDate: row.reviewDate || null,
      }),
    });
    if (!res.ok) return setMsg("Could not save.");
    setEdit(false);
    setMsg(null);
  }
  return (
    <Card className="space-y-2 p-4 text-sm">
      <p className="font-semibold">
        {o.itemRef} <span className="font-normal">{o.wording}</span>
        <ItemMarkers {...o.markers} />
      </p>
      {!edit ? (
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {FIELDS.map(([k, l]) => (
            <div key={k}>
              <dt className="text-xs text-[var(--ink-muted)]">{l}</dt>
              <dd>{(row[k] as string | null) || "Not set"}</dd>
            </div>
          ))}
          <div>
            <dt className="text-xs text-[var(--ink-muted)]">Review date</dt>
            <dd>{row.reviewDate ? new Date(row.reviewDate).toLocaleDateString("en-GB") : "Not set"}</dd>
          </div>
        </dl>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {FIELDS.map(([k, l]) => (
            <label key={k} className="flex flex-col gap-1">
              {l}
              <textarea className={field} maxLength={2000} value={(row[k] as string | null) ?? ""} onChange={(e) => setRow({ ...row, [k]: e.target.value })} />
            </label>
          ))}
          <label className="flex flex-col gap-1">
            Review date
            <input type="date" className={field} value={row.reviewDate?.slice(0, 10) ?? ""} onChange={(e) => setRow({ ...row, reviewDate: e.target.value || null })} />
          </label>
        </div>
      )}
      {canEdit && (
        <div className="flex gap-2">
          {edit ? (
            <>
              <Button size="sm" onClick={() => void save()}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setRow(o); setEdit(false); }}>
                Cancel
              </Button>
            </>
          ) : (
            <button className="text-sm underline" onClick={() => setEdit(true)}>
              Set measures
            </button>
          )}
          {msg && <span className="text-red-700">{msg}</span>}
        </div>
      )}
    </Card>
  );
}
