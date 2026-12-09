"use client";

import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import type { ExtractedPlan } from "@/lib/ehcp-extract";

type PendingPlan = { id: string; versionNumber: number; extracted: ExtractedPlan | null };

const CONFIDENCE_TONE = { high: "ok", medium: "warn", low: "danger" } as const;
type Corrected = ExtractedPlan & { corrections?: { itemRef: string; field: string; from: string | null; to: string }[] };

/** B5: correct one value that was misread from the plan document. */
function Correct({
  planId,
  target,
  itemRef,
  fields,
  onDone,
}: {
  planId: string;
  target: "provision" | "outcome";
  itemRef: string;
  fields: [string, string, string | undefined][];
  onDone: (x: ExtractedPlan) => void;
}) {
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  if (!open) return <button className="text-xs underline" onClick={() => setOpen(true)}>Correct</button>;
  return (
    <div className="mt-1 space-y-1">
      {fields.map(([key, label, current]) => (
        <input
          key={key}
          className="w-full rounded-md border border-[var(--line)] bg-white px-2 py-1 text-xs"
          placeholder={label}
          defaultValue={current ?? ""}
          onChange={(e) => setVals({ ...vals, [key]: e.target.value })}
        />
      ))}
      <Button
        size="sm"
        onClick={async () => {
          let latest: ExtractedPlan | null = null;
          for (const [key, value] of Object.entries(vals)) {
            const res = await fetch(`/api/plans/${planId}/extracted`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target, itemRef, field: key, value }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) return setErr(String(d.error ?? res.status).replace(/_/g, " ").toLowerCase());
            latest = d.extracted;
          }
          if (latest) onDone(latest);
          setOpen(false);
        }}
      >
        Save correction
      </Button>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}

function PlanReview({
  plan,
  busy,
  onActivate,
  onCorrected,
}: {
  plan: PendingPlan;
  busy: boolean;
  onActivate: (differs: boolean) => void;
  onCorrected: (x: ExtractedPlan) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [differs, setDiffers] = useState(false);
  const x = plan.extracted as Corrected | null;
  if (!x) return null;
  return (
    <div className="space-y-4 rounded-xl border border-[var(--line)] bg-white/70 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">Check plan v{plan.versionNumber} before activating</p>
        {x.confidence && (
          <Badge tone={CONFIDENCE_TONE[x.confidence]}>{x.confidence} confidence ({x.format})</Badge>
        )}
      </div>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Child</dt>
          <dd>{x.childName || "not found"}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Date of birth</dt>
          <dd>{x.dateOfBirth || "not found"}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Local authority</dt>
          <dd>{x.localAuthority || "not found"}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--ink-muted)]">Plan reference</dt>
          <dd>{x.ehcpReference || "not found"}</dd>
        </div>
      </dl>
      {x.flags.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg bg-amber-50 py-2 pl-6 pr-3 text-amber-950">
          {x.flags.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
      <div>
        <p className="mb-1 font-medium">Provision found ({x.provisions.length})</p>
        {x.provisions.length ? (
          <table className="w-full text-left text-xs">
            <thead className="text-[var(--ink-muted)]">
              <tr>
                <th className="py-1 pr-2">Ref</th>
                <th className="py-1 pr-2">Provision</th>
                <th className="py-1 pr-2">Frequency</th>
                <th className="py-1">Provided by</th>
              </tr>
            </thead>
            <tbody>
              {x.provisions.map((p) => (
                <tr key={p.itemRef} className="border-t border-[var(--line)] align-top">
                  <td className="py-1 pr-2 font-medium">{p.itemRef}</td>
                  <td className="py-1 pr-2">
                    {p.wording}
                    <Correct
                      planId={plan.id}
                      target="provision"
                      itemRef={p.itemRef}
                      fields={[["wording", "Wording", p.wording], ["frequency", "Frequency", p.frequencyText], ["provider", "Provided by", p.providedByText]]}
                      onDone={onCorrected}
                    />
                  </td>
                  <td className="py-1 pr-2">{p.frequencyText || "—"}</td>
                  <td className="py-1">{p.providedByText || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-[var(--ink-muted)]">None.</p>
        )}
      </div>
      <div>
        <p className="mb-1 font-medium">Outcomes found ({x.outcomes.length})</p>
        <ul className="space-y-1 text-xs">
          {x.outcomes.map((o) => (
            <li key={o.itemRef}>
              <span className="font-medium">{o.itemRef}</span> {o.wording}
              {o.measureMethod && <span className="text-[var(--ink-muted)]"> · measured by {o.measureMethod}</span>}
              <Correct planId={plan.id} target="outcome" itemRef={o.itemRef} fields={[["wording", "Wording", o.wording]]} onDone={onCorrected} />
            </li>
          ))}
        </ul>
      </div>
      {!!x.corrections?.length && (
        <div className="rounded-lg bg-sky-50 p-2 text-xs">
          <p className="font-medium">Corrections made to the extracted copy (the plan will be marked as differing from the original document):</p>
          <ul className="list-disc pl-5">
            {x.corrections.map((c, i) => (
              <li key={i}>
                {c.itemRef} {c.field}: &ldquo;{c.from ?? "blank"}&rdquo; to &ldquo;{c.to}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span>I have checked every item above against the original plan document.</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={differs} onChange={(e) => setDiffers(e.target.checked)} />
        <span>Some extracted wording differs from the original (record this on the plan).</span>
      </label>
      <Button disabled={!checked || busy} onClick={() => onActivate(differs)}>
        Activate plan v{plan.versionNumber}
      </Button>
    </div>
  );
}

export function PupilActions({
  pupilId,
  pendingPlan,
  role,
}: {
  pupilId: string;
  pendingPlan?: PendingPlan | null;
  role: string;
}) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<PendingPlan | null>(pendingPlan || null);
  const canImport = ["SENCO", "SCHOOL_ADMIN", "LA_USER", "LA_ADMIN"].includes(role);

  async function importPlan() {
    if (!file) return setMsg("Choose the plan file first (.docx, .pdf or .txt)");
    setBusy(true);
    setMsg("");
    try {
      const fd = new FormData();
      fd.set("pupilId", pupilId);
      fd.set("file", file);
      const res = await fetch("/api/plans/import", { method: "POST", body: fd, credentials: "include" });
      const data = await res.json();
      if (!res.ok) return setMsg(data.message || data.error || "Import failed");
      setPending({ id: data.plan.id, versionNumber: data.plan.versionNumber, extracted: data.extracted });
      setMsg(`Imported as v${data.plan.versionNumber}. Check the extraction below, then activate.`);
    } finally {
      setBusy(false);
    }
  }

  async function activate(differsFromOriginal: boolean) {
    if (!pending) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${pending.id}/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ differsFromOriginal }),
      });
      const data = await res.json();
      setMsg(res.ok ? `Activated plan v${data.plan.versionNumber}` : data.error);
      if (res.ok) location.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3 p-5">
      <div>
        <h3 className="font-display text-lg font-semibold">Actions</h3>
        <p className="text-sm text-[var(--ink-muted)]">
          Import the plan issued by the local authority, check what was read from it, then activate it.
        </p>
      </div>
      {canImport && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".docx,.pdf,.txt"
            className="text-sm"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          <Button disabled={busy || !file} onClick={() => void importPlan()}>
            Import EHCP
          </Button>
        </div>
      )}
      {canImport && pending && <PlanReview plan={pending} busy={busy} onActivate={(d) => void activate(d)} onCorrected={(x) => setPending({ ...pending, extracted: x })} />}
      {msg && <p className="text-sm text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
