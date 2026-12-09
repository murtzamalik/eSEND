"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Item = {
  kind: string;
  id: string;
  pupilId: string;
  pupilName: string;
  authorName: string | null;
  authorRole: string | null;
  summary: string;
  createdAt: string;
  sensitive: boolean;
  why: string | null;
};
const KIND: Record<string, string> = { delivery: "Session record", observation: "Note", comment: "Family comment", rating: "Progress rating", voice: "Pupil's views" };

function Row({ item, onDone }: { item: Item; onDone: (id: string) => void }) {
  const [checked, setChecked] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function act(decision: string) {
    const res = await fetch("/api/approvals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: item.kind, id: item.id, decision, checked }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(String(d.error ?? res.status).replace(/_/g, " ").toLowerCase());
    onDone(item.id);
  }
  return (
    <Card className={`space-y-2 p-4 text-sm ${item.sensitive ? "border-amber-300" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <Link href={`/app/pupils/${item.pupilId}`} className="font-semibold text-[var(--accent)]">
            {item.pupilName}
          </Link>{" "}
          <span className="text-[var(--ink-muted)]">
            {KIND[item.kind] ?? item.kind} · {item.authorName ?? "unknown"} · {new Date(item.createdAt).toLocaleString("en-GB")}
          </span>
        </span>
        {item.why && <Badge tone="warn">{item.why}</Badge>}
      </div>
      <p className="whitespace-pre-wrap">{item.summary}</p>
      {item.sensitive && (
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          I have checked this for information about other people and for safeguarding concerns.
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={item.sensitive && !checked} onClick={() => void act("APPROVE")}>
          Approve
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void act("RETURN")}>
          Return to author
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void act("REJECT")}>
          Reject
        </Button>
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </Card>
  );
}

export function ApprovalQueue({ items }: { items: Item[] }) {
  const [list, setList] = useState(items);
  const done = (id: string) => setList(list.filter((i) => i.id !== id));
  const first = list.filter((i) => i.sensitive);
  const rest = list.filter((i) => !i.sensitive);
  return (
    <div className="space-y-6">
      {first.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Check first ({first.length})</h2>
          {first.map((i) => (
            <Row key={`${i.kind}-${i.id}`} item={i} onDone={done} />
          ))}
        </section>
      )}
      {rest.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold">Other records ({rest.length})</h2>
          {rest.map((i) => (
            <Row key={`${i.kind}-${i.id}`} item={i} onDone={done} />
          ))}
        </section>
      )}
      {!list.length && <p className="text-sm text-[var(--ink-muted)]">All done.</p>}
    </div>
  );
}
