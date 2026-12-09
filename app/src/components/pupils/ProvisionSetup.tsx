"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ItemMarkers, type Markers } from "./ItemMarkers";

type Schedule = { daysOfWeek: number[]; startHour: number; startMinute: number; durationMinutes: number };
export type SetupItem = {
  id: string;
  itemRef: string;
  wording: string;
  frequencyText: string | null;
  providedByText: string | null;
  isSchoolOnly: boolean;
  assigneeUserId: string | null;
  schedule: Schedule | null;
  asNeeded: boolean;
  differs: { planned: number; scheduled: number } | null;
  markers?: Markers;
};
type Person = { id: string; name: string; role: string };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";
const pad = (n: number) => String(n).padStart(2, "0");
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Provision list with timetable, assignment and school-only items (C1, C2, C5). Read-only unless canEdit. */
export function ProvisionSetup({ pupilId, items, canEdit }: { pupilId: string; items: SetupItem[]; canEdit: boolean }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!canEdit) return;
    void fetch("/api/staff").then(async (r) => {
      if (!r.ok) return;
      const d = await r.json();
      setPeople([...d.staff, ...(d.professionals || [])].filter((p: Person & { accessRevokedAt?: string | null }) => !p.accessRevokedAt));
    });
  }, [canEdit]);

  const name = (id: string | null) => people.find((p) => p.id === id)?.name;
  const when = (s: Schedule) =>
    `${s.daysOfWeek.map((d) => DAYS[d - 1]).join(", ")} at ${pad(s.startHour)}:${pad(s.startMinute)} for ${s.durationMinutes} min`;

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">Provision</h2>
        {canEdit && (
          <Button size="sm" variant="secondary" onClick={() => setAdding(!adding)}>
            Add school-only provision
          </Button>
        )}
      </div>
      {adding && <AddSchoolOnly pupilId={pupilId} onDone={() => location.reload()} />}
      <ul className="space-y-3">
        {items.map((p) => (
          <li key={p.id}>
            <Card className="p-4 text-sm">
              <p className="font-semibold">
                {p.itemRef} <span className="font-normal text-[var(--ink-muted)]">{p.wording}</span>
                <ItemMarkers {...p.markers} />
              </p>
              {p.frequencyText && <p className="mt-1 text-[var(--ink-muted)]">Plan: {p.frequencyText}</p>}
              <p className="mt-1">
                {p.asNeeded ? "Recorded as needed" : p.schedule ? `Timetable: ${when(p.schedule)}` : "No timetable yet"}
                {p.assigneeUserId && canEdit && <> · delivered by {name(p.assigneeUserId) ?? "assigned person"}</>}
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                {p.isSchoolOnly && <Badge tone="neutral">School-only, not part of the EHCP</Badge>}
                {p.differs && <Badge tone="warn">Plan says {p.differs.planned} a week, timetable has {p.differs.scheduled}</Badge>}
              </div>
              {canEdit && open !== p.id && (
                <button className="mt-2 text-sm underline" onClick={() => setOpen(p.id)}>
                  Set timetable and who delivers it
                </button>
              )}
              {canEdit && open === p.id && <Editor item={p} people={people} onClose={() => setOpen(null)} />}
            </Card>
          </li>
        ))}
        {!items.length && (
          <Card className="p-4 text-sm text-[var(--ink-muted)]">No provision yet. Import and activate this pupil&apos;s EHCP first.</Card>
        )}
      </ul>
    </section>
  );
}

function Editor({ item, people, onClose }: { item: SetupItem; people: Person[]; onClose: () => void }) {
  const s = item.schedule ?? { daysOfWeek: [1, 3], startHour: 9, startMinute: 0, durationMinutes: 30 };
  const [days, setDays] = useState<number[]>(s.daysOfWeek);
  const [time, setTime] = useState(`${pad(s.startHour)}:${pad(s.startMinute)}`);
  const [duration, setDuration] = useState(s.durationMinutes);
  const [asNeeded, setAsNeeded] = useState(item.asNeeded);
  const [assignee, setAssignee] = useState(item.assigneeUserId ?? "");
  const [effective, setEffective] = useState(todayLocal());
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const changing = Boolean(item.schedule);

  async function save() {
    setMsg(null);
    const [h, m] = time.split(":").map(Number);
    const res = await fetch(`/api/provisions/${item.id}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scheduleJson: asNeeded ? undefined : { daysOfWeek: days, startHour: h, startMinute: m, durationMinutes: duration },
        recordingFrequency: asNeeded ? "as_needed" : "per_session",
        assigneeUserId: assignee || null,
        effectiveDate: effective,
        reason: reason || undefined,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      const why: Record<string, string> = {
        REASON_REQUIRED: "Give a reason for changing the timetable.",
        INVALID_SCHEDULE: "Pick at least one day and a school-hours time.",
        INVALID_ASSIGNEE: "That person cannot be assigned.",
      };
      return setMsg(why[d.error] ?? "Could not save.");
    }
    setMsg(`Saved. ${d.expectedSessionsCreated} upcoming session(s) created.`);
    setTimeout(() => location.reload(), 800);
  }

  return (
    <div className="mt-3 space-y-3 rounded-md border border-[var(--line)] p-3">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={asNeeded} onChange={(e) => setAsNeeded(e.target.checked)} /> Recorded as needed (no fixed timetable)
      </label>
      {!asNeeded && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={days.includes(i + 1)}
                  onChange={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1].sort())}
                />
                {d}
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1">
            Start
            <input type="time" className={field} min="06:00" max="19:00" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            Minutes
            <input type="number" className={`${field} w-20`} min={5} max={480} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          Delivered and recorded by
          <select className={field} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Not assigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.role.replace(/_/g, " ").toLowerCase()})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          From
          <input type="date" className={field} min={todayLocal()} value={effective} onChange={(e) => setEffective(e.target.value)} />
        </label>
      </div>
      {changing && (
        <input className={`${field} w-full`} maxLength={500} placeholder="Reason for the change (required when changing a timetable)" value={reason} onChange={(e) => setReason(e.target.value)} />
      )}
      <div className="flex gap-2">
        <Button size="sm" disabled={!asNeeded && !days.length} onClick={() => void save()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {msg && <span className="self-center text-[var(--ink-muted)]">{msg}</span>}
      </div>
      <p className="text-xs text-[var(--ink-muted)]">Sessions before the start date are never changed.</p>
    </div>
  );
}

function AddSchoolOnly({ pupilId, onDone }: { pupilId: string; onDone: () => void }) {
  const [f, setF] = useState({ wording: "", frequencyText: "", providedByText: "" });
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    const res = await fetch("/api/provisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId, ...f }),
    });
    if (!res.ok) return setErr("Could not add it. The pupil needs a current plan.");
    onDone();
  }
  return (
    <Card className="mb-3 space-y-2 p-3 text-sm">
      <p className="text-[var(--ink-muted)]">Extra support the school gives. It is labelled school-only and does not count toward the EHCP.</p>
      <input className={`${field} w-full`} placeholder="What the support is" value={f.wording} onChange={(e) => setF({ ...f, wording: e.target.value })} />
      <div className="flex flex-wrap gap-2">
        <input className={`${field} flex-1`} placeholder="How often (e.g. twice a week)" value={f.frequencyText} onChange={(e) => setF({ ...f, frequencyText: e.target.value })} />
        <input className={`${field} flex-1`} placeholder="Who provides it" value={f.providedByText} onChange={(e) => setF({ ...f, providedByText: e.target.value })} />
      </div>
      <Button size="sm" disabled={!f.wording.trim()} onClick={() => void save()}>
        Add
      </Button>
      {err && <p className="text-red-700">{err}</p>}
    </Card>
  );
}
