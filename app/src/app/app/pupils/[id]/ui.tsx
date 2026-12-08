"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

export function PupilActions({
  pupilId,
  planId,
  provisions,
  role,
  taUserId,
}: {
  pupilId: string;
  planId?: string;
  provisions: Array<{ id: string; itemRef: string }>;
  role: string;
  taUserId?: string;
}) {
  const [msg, setMsg] = useState("");
  const [lastPlanId, setLastPlanId] = useState(planId || "");
  const canImport = ["SENCO", "SCHOOL_ADMIN", "LA_USER", "LA_ADMIN"].includes(role);

  async function importPlan() {
    const blob = new Blob(
      ["EHCP Jamie Smith F-001 phonics 4 x 30 minutes F-003 as needed G-001 SALT"],
      { type: "text/plain" }
    );
    const file = new File([blob], "SAMPLE-EHCP-0001.txt");
    const fd = new FormData();
    fd.set("pupilId", pupilId);
    fd.set("file", file);
    const res = await fetch("/api/plans/import", { method: "POST", body: fd, credentials: "include" });
    const data = await res.json();
    if (res.ok) {
      setLastPlanId(data.plan.id);
      setMsg(`Imported v${data.plan.versionNumber} — verify then activate`);
    } else setMsg(data.error);
  }

  async function activate() {
    const id = lastPlanId || planId;
    if (!id) return setMsg("Import a plan first");
    const res = await fetch(`/api/plans/${id}/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: "{}",
    });
    const data = await res.json();
    setMsg(res.ok ? `Activated plan v${data.plan.versionNumber}` : data.error);
    if (res.ok) location.reload();
  }

  async function scheduleFirst() {
    const target = provisions.find((p) => p.itemRef === "F-001") || provisions[0];
    if (!target) return setMsg("Activate a plan with provisions first");
    const res = await fetch(`/api/provisions/${target.id}/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        scheduleJson: { daysOfWeek: [1, 2, 3, 4], startHour: 9, startMinute: 0, durationMinutes: 30 },
        recordingFrequency: "per_session",
        assigneeUserId: taUserId,
        effectiveDate: new Date().toISOString(),
      }),
    });
    const data = await res.json();
    setMsg(res.ok ? `Schedule saved; expected sessions: ${data.expectedSessionsCreated}` : data.error);
  }

  async function tryIllegalMutate() {
    const id = lastPlanId || planId;
    if (!id) return setMsg("No plan");
    const res = await fetch(`/api/plans/${id}/mutate`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ wording: "hacked" }),
    });
    const data = await res.json();
    setMsg(`Mutate attempt -> ${res.status} ${data.error}`);
  }

  return (
    <Card className="space-y-3 p-5">
      <div>
        <h3 className="font-display text-lg font-semibold">Actions</h3>
        <p className="text-sm text-[var(--ink-muted)]">Role-gated plan import, activate, and schedule.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canImport && <Button onClick={() => void importPlan()}>Import EHCP</Button>}
        {canImport && (
          <Button variant="secondary" onClick={() => void activate()}>
            Activate verified plan
          </Button>
        )}
        {role === "SENCO" && (
          <Button variant="soft" onClick={() => void scheduleFirst()}>
            Schedule F-001
          </Button>
        )}
        {canImport && (
          <Button variant="danger" onClick={() => void tryIllegalMutate()}>
            Test plan mutate deny
          </Button>
        )}
      </div>
      {msg && <p className="text-sm text-[var(--ink-muted)]">{msg}</p>}
    </Card>
  );
}
