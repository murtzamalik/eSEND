"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Info = {
  dueOn: string;
  decisionOpen: boolean;
  holder: string;
  decidedAt: string | null;
  family: { userId: string; name: string; label: string | null; access: string; rightsHolder: boolean }[];
};
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";
const HOLDER: Record<string, string> = { PARENT: "Parents", YOUNG_PERSON: "The young person", REPRESENTATIVE: "A representative" };

/** A9: shown once the end of compulsory school age is within 60 days, or after a decision. */
export function RightsPanel({ pupilId, canDecide }: { pupilId: string; canDecide: boolean }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [f, setF] = useState({ holder: "YOUNG_PERSON", youngPersonEmail: "", representativeUserId: "", capacityAssessedBy: "", capacityAssessedOn: "", note: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/pupils/${pupilId}/rights`);
    if (r.ok) setInfo(await r.json());
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);
  if (!info || (!info.decisionOpen && !info.decidedAt)) return null;
  const day = new Date(info.dueOn).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return (
    <Card className="space-y-2 p-4 text-sm">
      <h2 className="font-display text-lg font-semibold">Rights at 16</h2>
      <p>
        Compulsory school age ends on {day}. Rights holder: <Badge tone={info.decidedAt ? "ok" : "warn"}>{HOLDER[info.holder] ?? info.holder}</Badge>
      </p>
      {canDecide && !info.decidedAt && (
        <div className="space-y-2">
          <p className="text-[var(--ink-muted)]">Nothing changes until you record the decision. Parents become view-only unless chosen as representative. These rules are provisional until confirmed.</p>
          <select className={field} value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })}>
            <option value="YOUNG_PERSON">The young person takes over</option>
            <option value="REPRESENTATIVE">The young person lacks capacity: a representative acts</option>
          </select>
          {f.holder === "YOUNG_PERSON" ? (
            <input className={`${field} w-full`} placeholder="The young person's email, for their own account" value={f.youngPersonEmail} onChange={(e) => setF({ ...f, youngPersonEmail: e.target.value })} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <select className={field} value={f.representativeUserId} onChange={(e) => setF({ ...f, representativeUserId: e.target.value })}>
                <option value="">Representative…</option>
                {info.family.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input className={field} placeholder="Capacity assessed by" value={f.capacityAssessedBy} onChange={(e) => setF({ ...f, capacityAssessedBy: e.target.value })} />
              <input type="date" className={field} value={f.capacityAssessedOn} onChange={(e) => setF({ ...f, capacityAssessedOn: e.target.value })} />
            </div>
          )}
          <input className={`${field} w-full`} placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <Button
            size="sm"
            onClick={async () => {
              const r = await fetch(`/api/pupils/${pupilId}/rights`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
              const d = await r.json().catch(() => ({}));
              setMsg(r.ok ? (d.invite ? `Recorded. Send this one-time link to ${d.invite.email}: ${d.invite.url}` : "Recorded.") : String(d.error ?? r.status).replace(/_/g, " ").toLowerCase());
              void load();
            }}
          >
            Record decision
          </Button>
        </div>
      )}
      {msg && <p className="break-all text-xs text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
