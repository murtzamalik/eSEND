"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Item = { itemRef: string; wording: string; frequency?: string | null; provider?: string | null };
type Change = { target: "provision" | "outcome"; op: "change" | "add" | "remove"; itemRef?: string; field?: "wording" | "frequency" | "provider"; newValue?: string; section?: string; frequency?: string; provider?: string };
type Draft = { id: string; changesJson: Change[]; reason: string | null; effectiveDate: string | null; authorityRef: string | null; updatedAt: string };

const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";
type Edits = Record<string, { wording?: string; frequency?: string; provider?: string; remove?: boolean }>;
type Added = { target: "provision" | "outcome"; wording: string; frequency: string; provider: string; section: string };

/** Turn the editor state into amendment changes, keeping only real differences. */
function toChanges(provisions: Item[], outcomes: Item[], edits: Edits, added: Added[]): Change[] {
  const out: Change[] = [];
  const scan = (target: "provision" | "outcome", items: Item[]) => {
    for (const i of items) {
      const e = edits[`${target}:${i.itemRef}`];
      if (!e) continue;
      if (e.remove) {
        out.push({ target, op: "remove", itemRef: i.itemRef });
        continue;
      }
      if (e.wording !== undefined && e.wording.trim() !== i.wording) out.push({ target, op: "change", itemRef: i.itemRef, field: "wording", newValue: e.wording });
      if (target === "provision") {
        if (e.frequency !== undefined && e.frequency.trim() !== (i.frequency ?? "")) out.push({ target, op: "change", itemRef: i.itemRef, field: "frequency", newValue: e.frequency });
        if (e.provider !== undefined && e.provider.trim() !== (i.provider ?? "")) out.push({ target, op: "change", itemRef: i.itemRef, field: "provider", newValue: e.provider });
      }
    }
  };
  scan("provision", provisions);
  scan("outcome", outcomes);
  for (const a of added.filter((a) => a.wording.trim())) {
    out.push({ target: a.target, op: "add", newValue: a.wording, section: a.section || undefined, frequency: a.frequency || undefined, provider: a.provider || undefined });
  }
  return out;
}

function fromChanges(changes: Change[]): { edits: Edits; added: Added[] } {
  const edits: Edits = {};
  const added: Added[] = [];
  for (const c of changes) {
    if (c.op === "add") {
      added.push({ target: c.target, wording: c.newValue ?? "", frequency: c.frequency ?? "", provider: c.provider ?? "", section: c.section ?? "F" });
      continue;
    }
    const k = `${c.target}:${c.itemRef}`;
    edits[k] = { ...edits[k], ...(c.op === "remove" ? { remove: true } : { [c.field!]: c.newValue }) };
  }
  return { edits, added };
}

export function PlanAmendmentEditor({ pupilId, provisions, outcomes }: { pupilId: string; provisions: Item[]; outcomes: Item[] }) {
  const [open, setOpen] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [added, setAdded] = useState<Added[]>([]);
  const [reason, setReason] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [authorityRef, setAuthorityRef] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/plans/drafts?pupilId=${pupilId}`);
    if (!res.ok) return;
    const d: Draft | undefined = (await res.json()).drafts[0];
    if (!d) return;
    setDraftId(d.id);
    setSavedAt(d.updatedAt);
    const s = fromChanges(d.changesJson);
    setEdits(s.edits);
    setAdded(s.added);
    setReason(d.reason ?? "");
    setEffectiveDate(d.effectiveDate ? d.effectiveDate.slice(0, 10) : "");
    setAuthorityRef(d.authorityRef ?? "");
    setOpen(true);
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);

  const changes = toChanges(provisions, outcomes, edits, added);
  const set = (k: string, patch: Edits[string]) => setEdits({ ...edits, [k]: { ...edits[k], ...patch } });

  async function save(issue: boolean) {
    setMsg(null);
    const res = await fetch("/api/plans/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId, draftId, changes, reason, effectiveDate: effectiveDate || undefined, authorityRef, issue }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setMsg(`Not saved: ${String(d.error ?? res.status).replace(/_/g, " ").toLowerCase()}.`);
    if (issue) return location.reload();
    setDraftId(d.draft.id);
    setSavedAt(d.draft.updatedAt);
    setMsg("Draft saved. Only local authority staff can see it.");
  }

  if (!open) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Prepare an amendment
      </Button>
    );
  }

  const row = (target: "provision" | "outcome", i: Item) => {
    const k = `${target}:${i.itemRef}`;
    const e = edits[k] ?? {};
    return (
      <li key={k} className={`space-y-1 rounded-md border border-[var(--line)] p-2 ${e.remove ? "opacity-60" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          <strong>{i.itemRef}</strong>
          <label className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={!!e.remove} onChange={(ev) => set(k, { remove: ev.target.checked })} /> Remove
          </label>
        </div>
        <textarea className={`${field} w-full`} rows={2} disabled={e.remove} value={e.wording ?? i.wording} onChange={(ev) => set(k, { wording: ev.target.value })} />
        {target === "provision" && (
          <div className="flex flex-wrap gap-2">
            <input className={field} disabled={e.remove} placeholder="Frequency" value={e.frequency ?? i.frequency ?? ""} onChange={(ev) => set(k, { frequency: ev.target.value })} />
            <input className={field} disabled={e.remove} placeholder="Provided by" value={e.provider ?? i.provider ?? ""} onChange={(ev) => set(k, { provider: ev.target.value })} />
          </div>
        )}
      </li>
    );
  };

  return (
    <Card className="space-y-4 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">Amend the plan</h3>
        <Badge tone="info">{savedAt ? `draft saved ${new Date(savedAt).toLocaleString("en-GB")}` : "not saved"}</Badge>
      </div>
      <p className="text-[var(--ink-muted)]">
        Changes stay hidden from the school and family until you issue them. Issuing creates a new plan version stamped with today&apos;s date and your name.
      </p>
      <div>
        <p className="mb-1 font-medium">Provision</p>
        <ul className="space-y-2">{provisions.map((p) => row("provision", p))}</ul>
      </div>
      <div>
        <p className="mb-1 font-medium">Outcomes</p>
        <ul className="space-y-2">{outcomes.map((o) => row("outcome", o))}</ul>
      </div>
      {added.map((a, idx) => (
        <div key={idx} className="space-y-1 rounded-md border border-dashed border-[var(--line)] p-2">
          <p className="text-xs font-medium">New {a.target}</p>
          <textarea className={`${field} w-full`} rows={2} value={a.wording} onChange={(e) => setAdded(added.map((x, j) => (j === idx ? { ...x, wording: e.target.value } : x)))} />
          {a.target === "provision" && (
            <div className="flex flex-wrap gap-2">
              <input className={`${field} w-16`} placeholder="Section" value={a.section} onChange={(e) => setAdded(added.map((x, j) => (j === idx ? { ...x, section: e.target.value } : x)))} />
              <input className={field} placeholder="Frequency" value={a.frequency} onChange={(e) => setAdded(added.map((x, j) => (j === idx ? { ...x, frequency: e.target.value } : x)))} />
              <input className={field} placeholder="Provided by" value={a.provider} onChange={(e) => setAdded(added.map((x, j) => (j === idx ? { ...x, provider: e.target.value } : x)))} />
            </div>
          )}
          <button className="text-xs underline" onClick={() => setAdded(added.filter((_, j) => j !== idx))}>Remove this</button>
        </div>
      ))}
      <div className="flex gap-3 text-xs">
        <button className="underline" onClick={() => setAdded([...added, { target: "provision", wording: "", frequency: "", provider: "", section: "F" }])}>Add provision</button>
        <button className="underline" onClick={() => setAdded([...added, { target: "outcome", wording: "", frequency: "", provider: "", section: "E" }])}>Add outcome</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className={`${field} sm:col-span-3`} placeholder="Reason for the amendment" value={reason} onChange={(e) => setReason(e.target.value)} />
        <label className="flex items-center gap-1">
          Takes effect <input type="date" className={field} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
        </label>
        <input className={field} placeholder="Decision or panel reference (optional)" value={authorityRef} onChange={(e) => setAuthorityRef(e.target.value)} />
      </div>
      <p className="text-[var(--ink-muted)]">{changes.length} change{changes.length === 1 ? "" : "s"}.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={!changes.length} onClick={() => void save(false)}>
          Save draft
        </Button>
        <Button size="sm" disabled={!changes.length || !reason.trim() || !effectiveDate} onClick={() => void save(true)}>
          Issue new version
        </Button>
        {draftId && (
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await fetch(`/api/plans/drafts?id=${draftId}&pupilId=${pupilId}`, { method: "DELETE" });
              location.reload();
            }}
          >
            Discard draft
          </Button>
        )}
      </div>
      {msg && <p className="text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
