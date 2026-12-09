"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui/primitives";
import { ItemMarkers, type Markers } from "./ItemMarkers";
import { MAX_EVIDENCE, RATINGS, ratingLabel } from "@/lib/ratings";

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
  ratings?: RatingRow[];
};
export type RatingRow = {
  id: string;
  rating: string;
  evidence: string;
  status: string;
  createdAt: string;
  by: string | null;
};
const FIELDS: [keyof OutcomeRow, string][] = [
  ["baseline", "Baseline"],
  ["target", "Target"],
  ["measureMethod", "How it is measured"],
  ["evidenceRequired", "Evidence needed"],
];
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

/** Section E outcomes with the school's operational measures (C7); the outcome wording stays as issued. */
export function OutcomeMeasures({
  outcomes,
  canEdit,
  canRate = false,
  approvesOwn = false,
}: {
  outcomes: OutcomeRow[];
  canEdit: boolean;
  canRate?: boolean;
  approvesOwn?: boolean;
}) {
  if (!outcomes.length) return null;
  return (
    <section>
      <h2 className="mb-3 font-display text-lg font-semibold">Outcomes</h2>
      <ul className="space-y-3">
        {outcomes.map((o) => (
          <li key={o.id}>
            <Outcome o={o} canEdit={canEdit} canRate={canRate} approvesOwn={approvesOwn} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Outcome({ o, canEdit, canRate, approvesOwn }: { o: OutcomeRow; canEdit: boolean; canRate: boolean; approvesOwn: boolean }) {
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
      <Progress outcomeId={o.id} initial={o.ratings ?? []} canRate={canRate} approvesOwn={approvesOwn} />
    </Card>
  );
}

const RATING_ERRORS: Record<string, string> = {
  INVALID_RATING: "Choose how the child is getting on.",
  EVIDENCE_REQUIRED: "Say what the rating is based on.",
  EVIDENCE_TOO_LONG: `Keep the evidence under ${MAX_EVIDENCE} characters.`,
};

/** G2: progress ratings against this outcome, and a form to add one. Approved by the SENCo before families see it. */
function Progress({ outcomeId, initial, canRate, approvesOwn }: { outcomeId: string; initial: RatingRow[]; canRate: boolean; approvesOwn: boolean }) {
  const [ratings, setRatings] = useState(initial);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState("");
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const latest = ratings.find((r) => r.status === "APPROVED");

  async function submit() {
    if (!rating) return setMsg({ ok: false, text: RATING_ERRORS.INVALID_RATING });
    if (!evidence.trim()) return setMsg({ ok: false, text: RATING_ERRORS.EVIDENCE_REQUIRED });
    setBusy(true);
    const res = await fetch(`/api/outcomes/${outcomeId}/ratings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, evidenceRef: evidence }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg({ ok: false, text: RATING_ERRORS[data.error] ?? "Could not save the rating." });
    const r = data.rating;
    setRatings([{ id: r.id, rating: r.rating, evidence: r.evidenceRef, status: r.status, createdAt: r.createdAt, by: "You" }, ...ratings]);
    setOpen(false);
    setRating("");
    setEvidence("");
    setMsg({
      ok: true,
      text: r.status === "APPROVED" ? "Rating saved. Families can now see it." : "Rating sent to the SENCo for approval.",
    });
  }

  if (!ratings.length && !canRate) return null;
  return (
    <div className="space-y-2 border-t border-[var(--line)] pt-2" aria-label="Progress">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
        Progress{latest ? `: ${ratingLabel(latest.rating)}` : ": not yet rated"}
      </p>
      {ratings.length > 0 && (
        <ul className="space-y-1">
          {ratings.slice(0, 5).map((r) => (
            <li key={r.id}>
              <span className="font-medium">{ratingLabel(r.rating)}</span>
              {r.status === "SUBMITTED" && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-900">Waiting for SENCo approval</span>}
              <span className="text-[var(--ink-muted)]">
                {" "}
                on {new Date(r.createdAt).toLocaleDateString("en-GB")}
                {r.by ? ` by ${r.by}` : ""}
              </span>
              <div className="text-[var(--ink-muted)]">Based on: {r.evidence}</div>
            </li>
          ))}
        </ul>
      )}
      {canRate &&
        (open ? (
          <div className="grid gap-2">
            <label className="flex flex-col gap-1">
              How is the child getting on with this goal?
              <select className={field} value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="">Choose…</option>
                {RATINGS.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              What is this based on? (for example, work samples, observations, assessment results)
              <textarea className={field} maxLength={MAX_EVIDENCE} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
            </label>
            {!approvesOwn && <p className="text-xs text-[var(--ink-muted)]">The SENCo approves ratings before families see them.</p>}
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => void submit()}>
                Save rating
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { setOpen(false); setMsg(null); }}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <button className="text-sm underline" onClick={() => { setOpen(true); setMsg(null); }}>
            Rate progress
          </button>
        ))}
      {msg && <p className={msg.ok ? "text-green-800" : "text-red-700"} role="status">{msg.text}</p>}
    </div>
  );
}
