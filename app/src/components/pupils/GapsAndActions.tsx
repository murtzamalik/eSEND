"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Gap = { id: string; startsAt: string; provisionRef: string };
type Action = { id: string; title: string; dueDate: string; status: string; gapRef: string | null; escalated: boolean };
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";
const inAWeek = () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

/** No-record gaps, with one-click "create action" (F2), and the pupil's action list. */
export function GapsAndActions({ pupilId, gaps }: { pupilId: string; gaps: Gap[] }) {
  const [actions, setActions] = useState<Action[]>([]);
  const [draft, setDraft] = useState<{ gapRef: string | null; title: string; dueDate: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/actions?pupilId=${encodeURIComponent(pupilId)}`);
    if (res.ok) setActions((await res.json()).actions);
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!draft) return;
    const res = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId, ...draft }),
    });
    if (!res.ok) return setMsg("Could not create the action.");
    setDraft(null);
    setMsg(null);
    void load();
  }

  async function update(id: string, change: { status?: string; escalated?: boolean }) {
    const res = await fetch("/api/actions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...change }),
    });
    if (res.ok) void load();
  }

  const withAction = new Set(actions.filter((a) => a.status === "OPEN").map((a) => a.gapRef));
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">Gaps and actions</h2>
        <Button variant="secondary" onClick={() => setDraft({ gapRef: null, title: "", dueDate: inAWeek() })}>
          New action
        </Button>
      </div>
      {gaps.length > 0 && (
        <Card className="p-3 text-sm">
          <p className="mb-2 font-medium">Sessions with no record</p>
          <ul className="space-y-1">
            {gaps.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2">
                <span>
                  {new Date(g.startsAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {g.provisionRef}
                </span>
                {withAction.has(g.id) ? (
                  <Badge tone="info">action open</Badge>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setDraft({ gapRef: g.id, title: `Follow up missing record: ${g.provisionRef} on ${fmt(g.startsAt)}`, dueDate: inAWeek() })}>
                    Create action
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {draft && (
        <Card className="flex flex-wrap items-end gap-2 p-3 text-sm">
          <input className={`${field} flex-1`} maxLength={300} value={draft.title} placeholder="What needs doing?" onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <input type="date" className={field} value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
          <Button disabled={!draft.title.trim()} onClick={save}>
            Save
          </Button>
          <Button variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </Card>
      )}
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <ul className="space-y-2">
        {actions.map((a) => (
          <li key={a.id}>
            <Card className="flex items-center justify-between gap-2 p-3 text-sm">
              <span className={a.status === "DONE" ? "text-[var(--ink-muted)] line-through" : ""}>
                {a.title} <span className="text-[var(--ink-muted)]">· due {fmt(a.dueDate)}</span>
              </span>
              <span className="flex items-center gap-1">
                {a.escalated && a.status === "OPEN" && <Badge tone="danger">escalated</Badge>}
                {!a.escalated && a.status === "OPEN" && (
                  <Button size="sm" variant="ghost" onClick={() => update(a.id, { escalated: true })}>
                    Escalate
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => update(a.id, { status: a.status === "DONE" ? "OPEN" : "DONE" })}>
                  {a.status === "DONE" ? "Reopen" : "Mark done"}
                </Button>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
