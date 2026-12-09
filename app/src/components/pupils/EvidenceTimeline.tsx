"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Item = {
  id: string;
  type: string;
  at: string;
  authorName: string | null;
  authorRole: string | null;
  provisionRef: string | null;
  outcomeRef: string | null;
  status: string | null;
  audience: string | null;
  summary: string;
  lateEntry: boolean;
};

const TYPES = ["delivery", "observation", "rating", "comment", "report", "concern"];
const AUDIENCES = [
  ["STAFF", "School staff"],
  ["SENCO_ONLY", "SENCo only"],
  ["PARENT", "Parents (after approval)"],
  ["LA", "Local authority"],
];
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

export function EvidenceTimeline({
  pupilId,
  provisions,
  canObserve,
  isFamily,
}: {
  pupilId: string;
  provisions: { id: string; itemRef: string }[];
  canObserve: boolean;
  isFamily: boolean;
}) {
  const [filters, setFilters] = useState({ from: "", to: "", provision: "", types: [] as string[] });
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useCallback(
    (extra: Record<string, string> = {}) => {
      const q = new URLSearchParams();
      if (filters.from) q.set("from", filters.from);
      if (filters.to) q.set("to", filters.to);
      if (filters.provision) q.set("provision", filters.provision);
      if (filters.types.length) q.set("types", filters.types.join(","));
      for (const [k, v] of Object.entries(extra)) q.set(k, v);
      return `/api/pupils/${pupilId}/timeline?${q}`;
    },
    [filters, pupilId]
  );

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(query());
    if (!res.ok) return setError("Could not load the timeline.");
    setItems((await res.json()).items);
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleType = (t: string) =>
    setFilters((f) => ({ ...f, types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] }));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">Evidence timeline</h2>
        <a className="text-sm font-medium text-[var(--accent)] underline" href={query({ format: "csv" })}>
          Export CSV
        </a>
      </div>
      <Card className="flex flex-wrap items-end gap-3 p-3 text-sm">
        <label className="flex flex-col gap-1">
          From
          <input type="date" className={field} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          To
          <input type="date" className={field} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          Provision
          <select className={field} value={filters.provision} onChange={(e) => setFilters({ ...filters, provision: e.target.value })}>
            <option value="">All</option>
            {provisions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.itemRef}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          {TYPES.map((t) => (
            <label key={t} className="flex items-center gap-1">
              <input type="checkbox" checked={filters.types.includes(t)} onChange={() => toggleType(t)} />
              {t}
            </label>
          ))}
        </div>
      </Card>

      {(canObserve || isFamily) && <AddNote pupilId={pupilId} canObserve={canObserve} isFamily={isFamily} onSaved={load} />}

      {error && <p className="text-sm text-red-700">{error}</p>}
      {items && !items.length && <Card className="p-4 text-sm text-[var(--ink-muted)]">Nothing recorded for these filters.</Card>}
      <ul className="space-y-2">
        {items?.map((i) => (
          <li key={`${i.type}-${i.id}`}>
            <Card className="p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                <Badge tone="info">{i.type}</Badge>
                <span>{new Date(i.at).toLocaleString("en-GB")}</span>
                {i.provisionRef && <span>· {i.provisionRef}</span>}
                {i.outcomeRef && <span>· {i.outcomeRef}</span>}
                {i.authorName && <span>· {i.authorName}</span>}
                {i.status && <Badge tone={i.status === "APPROVED" || i.status === "AUTO_PUBLISHED" ? "ok" : "neutral"}>{i.status}</Badge>}
                {i.audience && <span>· for {i.audience}</span>}
                {i.lateEntry && <Badge tone="warn">late entry</Badge>}
              </div>
              <p className="mt-1 whitespace-pre-wrap">{i.summary}</p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddNote({ pupilId, canObserve, isFamily, onSaved }: { pupilId: string; canObserve: boolean; isFamily: boolean; onSaved: () => void }) {
  const [kind, setKind] = useState<"comment" | "observation">(canObserve ? "observation" : "comment");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState(canObserve ? "SENCO_ONLY" : "STAFF");
  const [sensitive, setSensitive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await fetch(kind === "observation" ? "/api/observations" : "/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId, body, audience: isFamily ? undefined : audience, sensitive }),
    });
    setBusy(false);
    if (!res.ok) return setMsg("Could not save. Check the note is not empty or too long.");
    setBody("");
    setSensitive(false);
    setMsg(isFamily || kind === "observation" ? "Saved. It will be visible to others once the SENCo approves it." : "Saved.");
    onSaved();
  }

  return (
    <Card className="space-y-2 p-3 text-sm">
      <div className="flex flex-wrap gap-3">
        {canObserve && (
          <label className="flex items-center gap-1">
            <input type="radio" checked={kind === "observation"} onChange={() => setKind("observation")} /> Observation
          </label>
        )}
        <label className="flex items-center gap-1">
          <input type="radio" checked={kind === "comment"} onChange={() => setKind("comment")} /> {isFamily ? "Message to school" : "Comment"}
        </label>
      </div>
      <textarea
        className={`${field} min-h-20 w-full`}
        maxLength={5000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={kind === "observation" ? "What did you observe? Stick to facts." : "Write a comment"}
      />
      <div className="flex flex-wrap items-center gap-3">
        {!isFamily && (
          <label className="flex items-center gap-1">
            Visible to
            <select className={field} value={audience} onChange={(e) => setAudience(e.target.value)}>
              {AUDIENCES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "observation" && (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> Possibly sensitive
          </label>
        )}
        <Button disabled={busy || !body.trim()} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </Button>
        {msg && <span className="text-[var(--ink-muted)]">{msg}</span>}
      </div>
    </Card>
  );
}
