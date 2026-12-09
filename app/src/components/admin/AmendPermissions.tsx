"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/primitives";

type Person = { id: string; name: string; email: string; role: string; planAmendAllowed: boolean; accessRevokedAt: string | null };

/** J6: the LA admin decides which LA staff may draft and issue plan amendments. */
export function AmendPermissions() {
  const [staff, setStaff] = useState<Person[]>([]);
  const load = useCallback(async () => {
    const r = await fetch("/api/la/amenders");
    if (r.ok) setStaff((await r.json()).staff);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <Card className="space-y-2 p-4 text-sm">
      <h2 className="font-display text-lg font-semibold">Who can amend plans</h2>
      <p className="text-[var(--ink-muted)]">Schools can never amend a plan. Withdrawing this stops the person preparing or issuing amendments straight away.</p>
      <ul className="space-y-1">
        {staff
          .filter((s) => !s.accessRevokedAt)
          .map((s) => (
            <li key={s.id}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={s.planAmendAllowed}
                  onChange={async (e) => {
                    await fetch("/api/la/amenders", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: s.id, allowed: e.target.checked }) });
                    void load();
                  }}
                />
                {s.name} <span className="text-[var(--ink-muted)]">{s.email}</span>
              </label>
            </li>
          ))}
      </ul>
    </Card>
  );
}
