"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Spec = Record<string, { label: string; min: number; max: number; default: number; group: string }>;

export function SettingsForm({ schools }: { schools: { id: string; name: string }[] }) {
  const [tenantId, setTenantId] = useState(schools[0]?.id ?? "");
  const [spec, setSpec] = useState<Spec>({});
  const [values, setValues] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const q = schools.length ? `?tenantId=${tenantId}` : "";
  const load = useCallback(async () => {
    const res = await fetch(`/api/settings${q}`);
    if (!res.ok) return;
    const d = await res.json();
    setSpec(d.spec);
    setValues(d.values);
  }, [q]);
  useEffect(() => {
    void load();
  }, [load]);

  const groups = [...new Set(Object.values(spec).map((s) => s.group))];
  return (
    <div className="space-y-4">
      {schools.length > 0 && (
        <select className="rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm" value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      {groups.map((g) => (
        <Card key={g} className="space-y-2 p-4 text-sm">
          <h2 className="font-display text-lg font-semibold">{g}</h2>
          {Object.entries(spec)
            .filter(([, s]) => s.group === g)
            .map(([k, s]) => (
              <label key={k} className="flex items-center justify-between gap-3">
                <span>
                  {s.label} <span className="text-xs text-[var(--ink-muted)]">(default {s.default})</span>
                </span>
                <input
                  type="number"
                  min={s.min}
                  max={s.max}
                  className="w-24 rounded-md border border-[var(--line)] bg-white px-2 py-1"
                  value={values[k] ?? s.default}
                  onChange={(e) => setValues({ ...values, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
        </Card>
      ))}
      <Button
        onClick={async () => {
          const res = await fetch(`/api/settings${q}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
          const d = await res.json().catch(() => ({}));
          setMsg(res.ok ? "Saved." : (d.errors ?? [d.error]).join(". "));
        }}
      >
        Save settings
      </Button>
      {msg && <p className="text-sm text-[var(--ink-muted)]">{msg}</p>}
    </div>
  );
}
