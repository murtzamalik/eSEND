"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Block = { id: string; createdAt: string; reasonInternal: string; user: { id: string; name: string; email: string | null; role: string | null } };
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

/** SENCo/DPO only (A4). The blocked person sees an ordinary "no access" page; the reason stays here. */
export function AccessBlocksPanel({ pupilId }: { pupilId: string }) {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/pupils/${pupilId}/blocks`);
    if (res.ok) setBlocks((await res.json()).blocks);
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    setMsg(null);
    const res = await fetch(`/api/pupils/${pupilId}/blocks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, reason }),
    });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "" }));
      return setMsg(error === "USER_NOT_FOUND" ? "No account has that email." : "Could not add the block.");
    }
    setEmail("");
    setReason("");
    setMsg("Blocked. They can no longer open this pupil's record.");
    void load();
  }

  async function lift(id: string) {
    const res = await fetch(`/api/pupils/${pupilId}/blocks?blockId=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) void load();
  }

  return (
    <Card className="space-y-3 p-4 text-sm">
      <div>
        <h2 className="font-semibold">Blocked adults</h2>
        <p className="text-[var(--ink-muted)]">
          A blocked person is refused this pupil like anyone without access; they are not told why. Only the SENCo and DPO see this list.
        </p>
      </div>
      <ul className="space-y-2">
        {blocks.map((b) => (
          <li key={b.id} className="flex items-start justify-between gap-3 rounded-md border border-[var(--line)] p-2">
            <span>
              <strong>{b.user.name}</strong> {b.user.email && <span className="text-[var(--ink-muted)]">({b.user.email})</span>}
              <br />
              <span className="text-[var(--ink-muted)]">Reason (internal): {b.reasonInternal}</span>
            </span>
            <Button variant="ghost" onClick={() => lift(b.id)}>
              Lift block
            </Button>
          </li>
        ))}
        {!blocks.length && <li className="text-[var(--ink-muted)]">No one is blocked.</li>}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <input className={`${field} flex-1`} placeholder="Email of the person to block" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={`${field} flex-1`} maxLength={1000} placeholder="Reason (internal only)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button variant="danger" disabled={!email.trim() || !reason.trim()} onClick={add}>
          Block
        </Button>
      </div>
      {msg && <p className="text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
