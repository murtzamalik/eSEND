"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Link = { id: string; otherTenantId: string; schoolName: string; secondSchoolMay: string };
type School = { id: string; name: string };
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";

/** A10: register the pupil at a second school and decide what that school may do. */
export function DualRegistrationPanel({ pupilId }: { pupilId: string }) {
  const [links, setLinks] = useState<Link[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [pick, setPick] = useState("");
  const [may, setMay] = useState("READ");
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch(`/api/pupils/${pupilId}/dual`);
    if (!res.ok) return;
    const d = await res.json();
    setLinks(d.links);
    setSchools(d.schools);
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async (otherTenantId: string, secondSchoolMay: string) => {
    const res = await fetch(`/api/pupils/${pupilId}/dual`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ otherTenantId, secondSchoolMay }) });
    setMsg(res.ok ? "Saved." : "Could not save.");
    void load();
  };
  return (
    <Card className="space-y-3 p-4 text-sm">
      <h3 className="font-semibold">Dual registration</h3>
      <p className="text-[var(--ink-muted)]">
        Leaders at a second school can see this pupil. Choose whether they can also add notes and session records. The plan and decisions stay with this school.
      </p>
      {links.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--line)] p-2">
          <strong>{l.schoolName}</strong>
          <span className="flex items-center gap-2">
            <select className={field} value={l.secondSchoolMay} onChange={(e) => void save(l.otherTenantId, e.target.value)}>
              <option value="READ">Can view</option>
              <option value="RECORD">Can view and record</option>
            </select>
            <Button size="sm" variant="ghost" onClick={async () => { await fetch(`/api/pupils/${pupilId}/dual?linkId=${l.id}`, { method: "DELETE" }); void load(); }}>
              End
            </Button>
          </span>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <select className={field} value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Add a second school…</option>
          {schools.filter((s) => !links.some((l) => l.otherTenantId === s.id)).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select className={field} value={may} onChange={(e) => setMay(e.target.value)}>
          <option value="READ">Can view</option>
          <option value="RECORD">Can view and record</option>
        </select>
        <Button size="sm" disabled={!pick} onClick={() => void save(pick, may).then(() => setPick(""))}>
          Add
        </Button>
      </div>
      {msg && <p className="text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
