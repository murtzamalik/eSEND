"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

/** About me (H4). Everyone with access reads it; the SENCo keeps it up to date. */
export function AboutMe({ pupilId, canEdit }: { pupilId: string; canEdit: boolean }) {
  const [body, setBody] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/pupils/${pupilId}/about-me`).then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      setBody(d.body);
      setUpdatedAt(d.updatedAt);
    });
  }, [pupilId]);

  async function save() {
    setErr(null);
    const res = await fetch(`/api/pupils/${pupilId}/about-me`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: draft }),
    });
    if (!res.ok) return setErr("Could not save.");
    const d = await res.json();
    setBody(d.body);
    setUpdatedAt(d.updatedAt);
    setDraft(null);
  }

  if (body === null) return null;
  if (!body && !canEdit) return null;
  return (
    <Card className="space-y-2 p-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">About me</h2>
        {canEdit && draft === null && (
          <Button size="sm" variant="ghost" onClick={() => setDraft(body)}>
            {body ? "Update" : "Add"}
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--ink-muted)]">
        Strengths, likes and how I like to be helped. Kept by school beside Section A; it does not change the plan.
        {updatedAt && ` Last updated ${new Date(updatedAt).toLocaleDateString("en-GB")}.`}
      </p>
      {draft === null ? (
        <p className="whitespace-pre-wrap">{body || "Nothing written yet."}</p>
      ) : (
        <div className="space-y-2">
          <textarea className="min-h-32 w-full rounded-md border border-[var(--line)] bg-white p-2" maxLength={10000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" disabled={!draft.trim()} onClick={() => void save()}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          {err && <p className="text-red-700">{err}</p>}
        </div>
      )}
    </Card>
  );
}
