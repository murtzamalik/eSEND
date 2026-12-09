"use client";

import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import type { ExtractedPlan } from "@/lib/ehcp-extract";

type PendingPlan = { id: string; versionNumber: number; extracted: ExtractedPlan | null };

const CONFIDENCE_TONE = { high: "ok", medium: "warn", low: "danger" } as const;

function PlanReview({
  plan,
  busy,
  onActivate,
}: {
  plan: PendingPlan;
  busy: boolean;
  onActivate: (differs: boolean) => void;
}) {
  const [checked, setChecked] = useState(false);
  const [differs, setDiffers] = useState(false);
  const x = plan.extracted;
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
                  <td className="py-1 pr-2">{p.wording}</td>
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
            </li>
          ))}
        </ul>
      </div>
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
  planId,
  pendingPlan,
  provisions,
  role,
  taUserId,
}: {
  pupilId: string;
  planId?: string;
  pendingPlan?: PendingPlan | null;
  provisions: Array<{ id: string; itemRef: string }>;
  role: string;
  taUserId?: string;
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

  async function scheduleFirst() {
    const target = provisions.find((p) => p.itemRef === "F-001") || provisions[0];
    if (!target) return setMsg("Activate a plan with provisions first");
    const res = await fetch(`/api/provisions/${target.id}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        scheduleJson: { daysOfWeek: [1, 2, 3, 4], startHour: 9, startMinute: 0, durationMinutes: 30 },
        recordingFrequency: "per_session",
        assigneeUserId: taUserId,
        effectiveDate: new Date().toISOString(),
      }),
    });
    const data = await res.json();
    setMsg(res.ok ? `Schedule saved; expected sessions: ${data.expectedSessionsCreated}` : data.error);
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
      {canImport && pending && <PlanReview plan={pending} busy={busy} onActivate={(d) => void activate(d)} />}
      {role === "SENCO" && planId && (
        <div>
          <Button variant="soft" onClick={() => void scheduleFirst()}>
            Schedule F-001
          </Button>
        </div>
      )}
      {msg && <p className="text-sm text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
