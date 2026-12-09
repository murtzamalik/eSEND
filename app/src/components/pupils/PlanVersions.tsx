"use client";

import { useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";

type Version = {
  id: string;
  versionNumber: number;
  status: string;
  issueDate: string | null;
  effectiveDate: string | null;
  reasonForChange: string | null;
  differsFromOriginal: boolean;
  hasOriginal: boolean;
};

type Change = {
  kind: "added" | "removed" | "changed";
  itemRef: string;
  fields?: string[];
  from?: { wording: string; frequencyText?: string; providedByText?: string };
  to?: { wording: string; frequencyText?: string; providedByText?: string };
};

const STATUS_TONE: Record<string, "ok" | "warn" | "danger" | "info" | "neutral"> = {
  CURRENT: "ok",
  AWAITING_ACTIVATION: "warn",
  SUPERSEDED: "neutral",
  WITHDRAWN: "danger",
  CEASED: "danger",
  AMENDED: "info",
  DRAFT: "neutral",
};

const FIELD_LABEL: Record<string, string> = {
  wording: "wording",
  frequencyText: "frequency",
  providedByText: "provider",
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB") : "—");

/** Plan lifecycle (B7), original download (B6) and version comparison (J4). */
export function PlanVersions({ versions }: { versions: Version[] }) {
  const [from, setFrom] = useState(versions[1]?.id || "");
  const [to, setTo] = useState(versions[0]?.id || "");
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [error, setError] = useState("");

  async function compare() {
    setError("");
    setChanges(null);
    const res = await fetch(`/api/plans/compare?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      credentials: "include",
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error || "Could not compare");
    setChanges(data.changes);
  }

  if (!versions.length) return null;
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">Plan versions</h2>
        <p className="text-sm text-[var(--ink-muted)]">
          The official plan as issued. School records are kept separately and never change it.
        </p>
      </div>
      <ul className="space-y-2 text-sm">
        {versions.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3 py-2">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">v{v.versionNumber}</span>
              <Badge tone={STATUS_TONE[v.status] || "neutral"}>{v.status.replaceAll("_", " ").toLowerCase()}</Badge>
              <span className="text-[var(--ink-muted)]">
                issued {fmt(v.issueDate)}
                {v.effectiveDate ? ` · effective ${fmt(v.effectiveDate)}` : ""}
              </span>
              {v.differsFromOriginal && <Badge tone="warn">extracted copy differs from original</Badge>}
              {v.reasonForChange && <span className="text-[var(--ink-muted)]">· {v.reasonForChange}</span>}
            </span>
            {v.hasOriginal && (
              <a className="text-xs font-medium text-[var(--accent)]" href={`/api/plans/${v.id}/original`}>
                Open original
              </a>
            )}
          </li>
        ))}
      </ul>
      {versions.length > 1 && (
        <div className="space-y-3 border-t border-[var(--line)] pt-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span>Compare</span>
            <select className="rounded-lg border border-[var(--line)] px-2 py-1" value={from} onChange={(e) => setFrom(e.target.value)}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>v{v.versionNumber}</option>
              ))}
            </select>
            <span>with</span>
            <select className="rounded-lg border border-[var(--line)] px-2 py-1" value={to} onChange={(e) => setTo(e.target.value)}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>v{v.versionNumber}</option>
              ))}
            </select>
            <Button size="sm" variant="secondary" disabled={!from || !to || from === to} onClick={() => void compare()}>
              Show changes
            </Button>
          </div>
          {error && <p className="text-rose-800">{error}</p>}
          {changes && !changes.length && <p className="text-[var(--ink-muted)]">No provision changes.</p>}
          {changes && changes.length > 0 && (
            <ul className="space-y-2">
              {changes.map((c) => (
                <li key={c.itemRef + c.kind} className="rounded-lg bg-[var(--surface-2)] px-3 py-2">
                  <span className="font-medium">{c.itemRef}</span>{" "}
                  <Badge tone={c.kind === "added" ? "ok" : c.kind === "removed" ? "danger" : "warn"}>{c.kind}</Badge>
                  {c.kind === "changed" && (
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {c.fields!.map((f) => (
                        <li key={f}>
                          {FIELD_LABEL[f]}: <s className="text-[var(--ink-muted)]">{(c.from as Record<string, string | undefined>)[f] || "—"}</s> →{" "}
                          {(c.to as Record<string, string | undefined>)[f] || "—"}
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.kind !== "changed" && <p className="mt-1 text-xs">{(c.to || c.from)!.wording}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
