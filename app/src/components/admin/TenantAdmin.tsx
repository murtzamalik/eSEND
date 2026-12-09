"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Org = { id: string; name: string; type: string; laId: string | null };
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

/** A1: platform operators create LAs and schools and invite each one's first administrator. */
export function TenantAdmin() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [f, setF] = useState({ type: "SCHOOL", name: "", laId: "", adminName: "", adminEmail: "", adminRole: "HEADTEACHER" });
  const [result, setResult] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/organisations");
    if (r.ok) setOrgs((await r.json()).organisations);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const las = orgs.filter((o) => o.type === "LA");
  return (
    <div className="space-y-4">
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-display text-lg font-semibold">Add a school or local authority</h2>
        <div className="flex flex-wrap gap-2">
          <select className={field} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, adminRole: e.target.value === "LA" ? "LA_ADMIN" : "HEADTEACHER" })}>
            <option value="SCHOOL">School</option>
            <option value="LA">Local authority</option>
          </select>
          <input className={field} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          {f.type === "SCHOOL" && (
            <select className={field} value={f.laId} onChange={(e) => setF({ ...f, laId: e.target.value })}>
              <option value="">Its local authority…</option>
              {las.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input className={field} placeholder="First administrator's name" value={f.adminName} onChange={(e) => setF({ ...f, adminName: e.target.value })} />
          <input className={field} placeholder="Their work email" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} />
          <select className={field} value={f.adminRole} onChange={(e) => setF({ ...f, adminRole: e.target.value })}>
            {(f.type === "LA" ? ["LA_ADMIN"] : ["HEADTEACHER", "SENCO", "SCHOOL_ADMIN"]).map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ").toLowerCase()}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!f.name.trim() || !f.adminName.trim() || !f.adminEmail.trim() || (f.type === "SCHOOL" && !f.laId)}
            onClick={async () => {
              const r = await fetch("/api/admin/organisations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: f.type, name: f.name, laId: f.laId || undefined, admin: { name: f.adminName, email: f.adminEmail, role: f.adminRole } }),
              });
              const d = await r.json().catch(() => ({}));
              setResult(r.ok ? `Created. Send this one-time link to ${f.adminEmail}: ${d.inviteUrl}` : `Not created: ${String(d.error ?? r.status).replace(/_/g, " ").toLowerCase()}`);
              if (r.ok) setF({ ...f, name: "", adminName: "", adminEmail: "" });
              void load();
            }}
          >
            Create
          </Button>
        </div>
        {result && <p className="break-all text-[var(--ink-muted)]">{result}</p>}
      </Card>
      <Card className="p-4 text-sm">
        <h2 className="mb-2 font-display text-lg font-semibold">Tenants</h2>
        <ul className="space-y-1">
          {las.map((l) => (
            <li key={l.id}>
              <strong>{l.name}</strong>
              <ul className="ml-4 list-disc">
                {orgs
                  .filter((o) => o.laId === l.id)
                  .map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
