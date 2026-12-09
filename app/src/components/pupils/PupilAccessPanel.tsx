"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";

type Staff = { id: string; name: string; email: string; role: string };
type ParentLink = { id: string; name: string; email: string; activated?: boolean; access?: string };
type Invite = { email: string; url: string };

/** Callers: pupils/[id]/page.tsx. APIs: GET/PUT /api/pupils/:id/access, GET /api/staff.
 * Schemas: PupilAssignment, ParentPupilLink (parentUserId per pupil — never global).
 * User: "arent visbile on TA, Teacher, second every student is being added in the same parent… complete flow" */
export function PupilAccessPanel({ pupilId, canManage }: { pupilId: string; canManage: boolean }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [parents, setParents] = useState<ParentLink[]>([]);
  const [parentEmails, setParentEmails] = useState("");
  const [msg, setMsg] = useState("");
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [accessRes, staffRes] = await Promise.all([
        fetch(`/api/pupils/${pupilId}/access`, { credentials: "include" }),
        canManage ? fetch("/api/staff", { credentials: "include" }) : Promise.resolve(null),
      ]);
      if (accessRes.ok) {
        const data = await accessRes.json();
        setSelected(new Set((data.assignees || []).map((a: Staff) => a.id)));
        setParents(data.parents || []);
      }
      if (staffRes?.ok) {
        const data = await staffRes.json();
        setStaff(data.staff || []);
      }
    })();
  }, [pupilId, canManage]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function saveAssignees() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/pupils/${pupilId}/access`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeUserIds: [...selected] }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.message || data.error || "Could not save assignments");
        return;
      }
      setSelected(new Set((data.assignees || []).map((a: Staff) => a.id)));
      setMsg("Staff assignments saved — TA/Teacher will see this pupil on their list");
    } finally {
      setBusy(false);
    }
  }

  async function linkParents() {
    const emails = parentEmails
      .split(/[,;]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    if (!emails.length) {
      setMsg("Enter at least one parent email for this pupil");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/pupils/${pupilId}/access`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentEmails: emails }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.message || data.error || "Could not link parents");
        return;
      }
      setParents(data.parents || []);
      setInvites(data.invites || []);
      setParentEmails("");
      setMsg(
        data.invites?.length
          ? "Parent linked. Send each new parent their invite link below so they can set their own password."
          : "Parent linked to this pupil only (not all children)"
      );
    } finally {
      setBusy(false);
    }
  }

  async function reinvite(parentUserId: string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/pupils/${pupilId}/access`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reinviteParentUserId: parentUserId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Could not create invite link");
        return;
      }
      setInvites(data.invites || []);
      setMsg("New invite link created. Any earlier link for this parent no longer works.");
    } finally {
      setBusy(false);
    }
  }

  async function setAccess(parentUserId: string, access: string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/pupils/${pupilId}/access`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentAccess: { parentUserId, access } }),
      });
      const data = await res.json();
      if (!res.ok) return setMsg(data.error || "Could not change access");
      setParents(data.parents || []);
      setMsg(access === "VIEW_ONLY" ? "This parent can now only view." : "This parent can view and contribute.");
    } finally {
      setBusy(false);
    }
  }

  async function unlink(parentUserId: string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`/api/pupils/${pupilId}/access`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unlinkParentUserId: parentUserId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(data.error || "Could not unlink");
        return;
      }
      setParents(data.parents || []);
      setMsg("Parent unlinked from this pupil");
    } finally {
      setBusy(false);
    }
  }

  if (!canManage && !parents.length && selected.size === 0) {
    return null;
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">Who can see this pupil</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          TA and Teacher only see pupils they are assigned to. Parents only see children linked to their
          account — each pupil has its own parent link.
        </p>
      </div>

      {canManage && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Assigned staff</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {staff.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selected.has(s.id)}
                    onChange={() => toggle(s.id)}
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
          <Button type="button" disabled={busy} onClick={() => void saveAssignees()}>
            Save staff assignments
          </Button>
        </div>
      )}

      <div className="space-y-3 border-t border-[var(--line)] pt-4">
        <p className="text-sm font-medium">Linked parents (this pupil only)</p>
        {parents.length ? (
          <ul className="space-y-2">
            {parents.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium">{p.name}</span>
                  <span className="text-[var(--ink-muted)]"> · {p.email}</span>
                  {p.activated === false && (
                    <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                      invite pending
                    </span>
                  )}
                </span>
                {canManage && (
                  <select
                    className="rounded-md border border-[var(--line)] bg-white px-2 py-1 text-xs"
                    value={p.access ?? "FULL"}
                    disabled={busy}
                    onChange={(e) => void setAccess(p.id, e.target.value)}
                    aria-label={`Access for ${p.name}`}
                  >
                    <option value="FULL">Can view and contribute</option>
                    <option value="VIEW_ONLY">View only</option>
                  </select>
                )}
                {canManage && p.activated === false && (
                  <button
                    type="button"
                    className="text-xs font-medium text-[var(--accent)]"
                    disabled={busy}
                    onClick={() => void reinvite(p.id)}
                  >
                    New invite link
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    className="text-xs font-medium text-rose-800"
                    disabled={busy}
                    onClick={() => void unlink(p.id)}
                  >
                    Unlink
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--ink-muted)]">No parent linked yet.</p>
        )}
        {canManage && (
          <div className="space-y-2">
            <Label htmlFor="parentEmailsAccess">Add parent email(s)</Label>
            <Input
              id="parentEmailsAccess"
              value={parentEmails}
              onChange={(e) => setParentEmails(e.target.value)}
              placeholder="parent@example.com (comma-separated for multiple)"
            />
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void linkParents()}>
              Link parent to this pupil
            </Button>
          </div>
        )}
      </div>

      {invites.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="font-medium text-amber-950">Invite links (valid 7 days, single use)</p>
          <p className="text-xs text-amber-900">
            Send each link only to that parent. Anyone with the link can set the account password.
          </p>
          <ul className="space-y-1">
            {invites.map((i) => (
              <li key={i.email} className="break-all">
                <span className="font-medium">{i.email}</span>: <code className="text-xs">{i.url}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {msg && <p className="text-sm text-[var(--accent-strong)]">{msg}</p>}
    </Card>
  );
}
