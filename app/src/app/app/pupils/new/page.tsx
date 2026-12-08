"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";

type Staff = { id: string; name: string; email: string; role: string };

const EMPTY = {
  legalName: "",
  preferredName: "",
  dateOfBirth: "",
  upn: "",
  admissionNumber: "",
  sex: "",
  yearGroup: "",
  tutorGroup: "",
  homeLanguage: "",
  senStatus: "",
  startDate: "",
  parentEmails: "",
};

/**
 * Route: /app/pupils/new (linked from app home).
 * APIs: GET /api/staff, POST /api/pupils { ...fields, assigneeUserIds, parentEmails }.
 * Schemas: Pupil + PupilAssignment + ParentPupilLink (per-pupil only).
 * User: "arent visbile on TA, Teacher, second every student is being added in the same parent… complete flow not a broke flow plz"
 */
export default function AddPupilPage() {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [assigneeUserIds, setAssigneeUserIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/staff", { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      const list: Staff[] = data.staff || [];
      setStaff(list);
      setAssigneeUserIds(new Set(list.filter((s) => s.role === "TA" || s.role === "TEACHER").map((s) => s.id)));
    })();
  }, []);

  function set(field: keyof typeof EMPTY, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function toggleAssignee(id: string) {
    setAssigneeUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const parentEmails = form.parentEmails
        .split(/[,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      const res = await fetch("/api/pupils", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          assigneeUserIds: [...assigneeUserIds],
          parentEmails,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail =
          Array.isArray(data.errors) && data.errors.length
            ? data.errors.map((x: { field: string; message: string }) => `${x.field}: ${x.message}`).join("; ")
            : data.message || data.error || "Could not create pupil";
        setError(detail);
        return;
      }
      router.push(`/app/pupils/${data.pupil.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rise-in mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/app" className="text-sm font-medium text-[var(--accent)]">
          ← Pupils
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Add pupil</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Create one pupil, assign staff who should see them, and optionally link that child&apos;s parent
          only.
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="legalName">Legal name *</Label>
            <Input id="legalName" required value={form.legalName} onChange={(e) => set("legalName", e.target.value)} />
          </div>
          <div>
            <Label htmlFor="preferredName">Preferred name</Label>
            <Input id="preferredName" value={form.preferredName} onChange={(e) => set("preferredName", e.target.value)} />
          </div>
          <div>
            <Label htmlFor="dateOfBirth">Date of birth *</Label>
            <Input
              id="dateOfBirth"
              type="date"
              required
              value={form.dateOfBirth}
              onChange={(e) => set("dateOfBirth", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="upn">UPN</Label>
            <Input id="upn" value={form.upn} onChange={(e) => set("upn", e.target.value)} placeholder="Unique Pupil Number" />
          </div>
          <div>
            <Label htmlFor="admissionNumber">Admission number</Label>
            <Input
              id="admissionNumber"
              value={form.admissionNumber}
              onChange={(e) => set("admissionNumber", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="sex">Sex</Label>
            <select
              id="sex"
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3.5 text-sm shadow-sm"
              value={form.sex}
              onChange={(e) => set("sex", e.target.value)}
            >
              <option value="">Not set</option>
              <option value="M">M</option>
              <option value="F">F</option>
              <option value="U">U</option>
              <option value="X">X</option>
            </select>
          </div>
          <div>
            <Label htmlFor="yearGroup">Year group</Label>
            <Input id="yearGroup" value={form.yearGroup} onChange={(e) => set("yearGroup", e.target.value)} placeholder="Year 4" />
          </div>
          <div>
            <Label htmlFor="tutorGroup">Tutor / class</Label>
            <Input id="tutorGroup" value={form.tutorGroup} onChange={(e) => set("tutorGroup", e.target.value)} placeholder="4B" />
          </div>
          <div>
            <Label htmlFor="homeLanguage">Home language</Label>
            <Input
              id="homeLanguage"
              value={form.homeLanguage}
              onChange={(e) => set("homeLanguage", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="senStatus">SEN status</Label>
            <select
              id="senStatus"
              className="h-11 w-full rounded-xl border border-[var(--line)] bg-white px-3.5 text-sm shadow-sm"
              value={form.senStatus}
              onChange={(e) => set("senStatus", e.target.value)}
            >
              <option value="">Not set</option>
              <option value="NONE">NONE</option>
              <option value="SEN_SUPPORT">SEN SUPPORT</option>
              <option value="EHCP">EHCP</option>
            </select>
          </div>
          <div>
            <Label htmlFor="startDate">Start date at school</Label>
            <Input id="startDate" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
          </div>

          <div className="sm:col-span-2 space-y-2 border-t border-[var(--line)] pt-4">
            <Label>Assign staff (required for TA / Teacher visibility)</Label>
            <p className="text-xs text-[var(--ink-muted)]">
              You (the creator) are always assigned. Tick TA and Teacher so they see this pupil on their
              home list and My Day.
            </p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {staff.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={assigneeUserIds.has(s.id)}
                      onChange={() => toggleAssignee(s.id)}
                    />
                    <span>
                      <span className="font-medium">{s.name}</span>
                      <span className="block text-xs text-[var(--ink-muted)]">
                        {s.role.replaceAll("_", " ")} · {s.email}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>

          <div className="sm:col-span-2 space-y-2 border-t border-[var(--line)] pt-4">
            <Label htmlFor="parentEmails">Parent email(s) for this pupil only</Label>
            <p className="text-xs text-[var(--ink-muted)]">
              Leave blank if none yet. Do not reuse one parent email for unrelated children unless they
              truly share that parent. Creates a parent account if the email is new.
            </p>
            <Input
              id="parentEmails"
              value={form.parentEmails}
              onChange={(e) => set("parentEmails", e.target.value)}
              placeholder="e.g. parent@home.test — only for THIS child"
            />
          </div>

          {error && <p className="sm:col-span-2 text-sm text-rose-800">{error}</p>}

          <div className="sm:col-span-2 flex flex-wrap gap-3 pt-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save pupil"}
            </Button>
            <Link
              href="/app/pupils/import"
              className="inline-flex h-10 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium"
            >
              Bulk import instead
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}
