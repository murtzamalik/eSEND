"use client";

import { useEffect, useState } from "react";
import { AccessDenied } from "@/components/ui/AccessDenied";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { useSession } from "@/components/session/SessionProvider";
import { homeForRole } from "@/lib/nav";

type Session = {
  id: string;
  pupilId: string;
  pupilName: string;
  pupilLegalName?: string;
  yearGroup?: string | null;
  tutorGroup?: string | null;
  provisionRef: string;
  provisionId: string;
  planVersionId: string;
  startsAt: string;
  unrecorded: boolean;
  status: string;
};

export default function MyDayPage() {
  const { user, loading: sessionLoading } = useSession();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  async function load() {
    const res = await fetch("/api/my-day", { credentials: "include" });
    if (res.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    const d = await res.json();
    setSessions(d.sessions || []);
    setLoading(false);
  }

  useEffect(() => {
    if (!sessionLoading && user) {
      if (!["SENCO", "TA", "TEACHER"].includes(user.role)) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      void load();
    }
  }, [sessionLoading, user]);

  async function log(s: Session, status: string) {
    setMsg("");
    const res = await fetch("/api/delivery/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        expectedSessionId: s.id,
        provisionItemId: s.provisionId,
        pupilId: s.pupilId,
        planVersionId: s.planVersionId,
        status,
        reason: status === "DELIVERED" ? undefined : "Staff recorded variance",
        occurredAt: s.startsAt,
        durationMinutes: 30,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg(data.error || "Failed");
    else {
      setMsg(`Logged ${status}`);
      await load();
    }
  }

  if (forbidden && user) {
    return (
      <AccessDenied
        homeHref={homeForRole(user.role)}
        message="My Day is for staff who capture daily delivery (SENCo, TA, Teacher)."
      />
    );
  }

  const open = sessions.filter((s) => s.unrecorded).length;

  return (
    <div className="rise-in mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-[var(--accent)]">Capture</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">My Day</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">Unrecorded expected sessions stay highlighted until logged.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone={open ? "warn" : "ok"}>{open} open</Badge>
        <Badge tone="neutral">{sessions.length} total today</Badge>
      </div>

      {msg && (
        <p className="rounded-xl border border-[var(--accent-muted)] bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--accent-strong)]">
          {msg}
        </p>
      )}

      {loading || sessionLoading ? (
        <p className="text-sm text-[var(--ink-muted)]">Loading sessions…</p>
      ) : sessions.length ? (
        <ul className="space-y-3">
          {sessions.map((s) => (
            <li key={s.id}>
              <Card className={`p-4 ${s.unrecorded ? "border-amber-300 bg-amber-50/40" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {s.pupilName} · {s.provisionRef}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                      {[s.yearGroup, s.tutorGroup ? `Class ${s.tutorGroup}` : null].filter(Boolean).join(" · ") ||
                        "Year unset"}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                      {new Date(s.startsAt).toLocaleString("en-GB")} · {s.status}
                    </p>
                  </div>
                  {s.unrecorded ? <Badge tone="warn">Needs log</Badge> : <Badge tone="ok">Recorded</Badge>}
                </div>
                {s.unrecorded && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => void log(s, "DELIVERED")}>
                      Delivered
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void log(s, "PARTIAL")}>
                      Partial
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void log(s, "CANCELLED")}>
                      Cancelled
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No sessions assigned today" body="Ask SENCo to schedule provision and assign you." />
      )}
    </div>
  );
}
