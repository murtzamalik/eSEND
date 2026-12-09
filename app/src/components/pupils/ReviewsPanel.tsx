"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { ratingLabel } from "@/lib/ratings";

type Contribution = { id: string; contributor: string; kind: string; dueDate: string | null; receivedAt: string | null; status: string; body: string | null };
type Snapshot = {
  provision?: { ref: string; wording: string; frequency: string | null; delivered: number; notDelivered: number; reasons: string[] }[];
  outcomes?: { ref: string; wording: string; target: string | null; latestRating: string | null }[];
  unrecordedSessions?: number;
  outstanding?: string[];
};
type Pack = {
  id: string;
  meetingDate: string | null;
  status: string;
  circulateBy: string | null;
  schoolReportBy: string | null;
  laDecisionBy: string | null;
  decisionLetterDate: string | null;
  appealDeadline: string | null;
  postponedFrom: string | null;
  postponedReason: string | null;
  snapshotJson: Snapshot | null;
  contributions: Contribution[];
};
export type ContributorOption = { userId: string; name: string; kind: string };

const field = "rounded-md border border-[var(--line)] bg-white px-2 py-1 text-sm";
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "not set");
const KIND_LABEL: Record<string, string> = { PARENT: "Family", PUPIL: "Pupil's views", SCHOOL: "School", PROFESSIONAL: "Professional" };

export function ReviewsPanel({ pupilId, contributorOptions }: { pupilId: string; contributorOptions: ContributorOption[] }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [lead, setLead] = useState(false);
  const [files, setFiles] = useState<Record<string, { id: string; filename: string }[]>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch(`/api/reviews?pupilId=${pupilId}`);
    if (!res.ok) return;
    const d = await res.json();
    setPacks(d.packs);
    setLead(d.lead);
    setFiles(d.files ?? {});
  }, [pupilId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>, ok: string, url = "/api/reviews") {
    setMsg(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    setMsg(res.ok ? ok : `Could not do that (${d.error ?? res.status}).`);
    void load();
    return res.ok;
  }

  if (!lead && packs.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-semibold">Annual reviews</h2>
      {lead && <NewReview options={contributorOptions} onCreate={(b) => act({ action: "create", pupilId, ...b }, "Review set up.")} />}
      {msg && <p className="text-sm text-[var(--ink-muted)]">{msg}</p>}
      {packs.map((p) => (
        <Card key={p.id} className="space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>Review meeting {day(p.meetingDate)}</strong>
            <span className="flex gap-1">
              {p.postponedFrom && <Badge tone="warn">moved from {day(p.postponedFrom)}</Badge>}
              <Badge tone={p.status === "FROZEN" ? "info" : "neutral"}>{p.status === "FROZEN" ? "pack circulated" : "being prepared"}</Badge>
              {lead && p.status === "FROZEN" && (
                <span className="text-xs">
                  <a className="underline" href={`/api/reviews/${p.id}/export?format=docx`}>Word</a>{" · "}
                  <a className="underline" href={`/api/reviews/${p.id}/export?format=html`} target="_blank" rel="noopener">Print or PDF</a>
                </span>
              )}
            </span>
          </div>
          {p.postponedReason && <p className="text-[var(--ink-muted)]">Reason for moving: {p.postponedReason}</p>}
          {lead && (
            <p className="text-[var(--ink-muted)]">
              Planning dates (defaults, to be confirmed): circulate by {day(p.circulateBy)}, school report to LA by {day(p.schoolReportBy)}, LA decision expected by {day(p.laDecisionBy)}.
            </p>
          )}
          <ul className="space-y-2">
            {p.contributions.map((c) => (
              <ContributionRow key={c.id} c={c} lead={lead} frozen={p.status === "FROZEN"} act={act} files={files[c.id] ?? []} />
            ))}
          </ul>
          {lead && <LeadTools pack={p} options={contributorOptions} act={act} />}
          {p.snapshotJson && <SnapshotView s={p.snapshotJson} />}
          {p.decisionLetterDate && (
            <p className="rounded-md bg-[var(--surface-2,#f5f5f4)] p-2">
              LA decision letter dated {day(p.decisionLetterDate)}. For information: a decision can usually be appealed within two months of the letter (around {day(p.appealDeadline)}). This is not legal advice; the letter itself gives the deadline.
            </p>
          )}
        </Card>
      ))}
    </section>
  );
}

function ContributionRow({ c, lead, frozen, act, files }: { c: Contribution; lead: boolean; frozen: boolean; act: (b: Record<string, unknown>, ok: string, url?: string) => Promise<boolean>; files: { id: string; filename: string }[] }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  async function upload() {
    if (!file) return true;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "REVIEW_CONTRIBUTION");
    fd.append("contributionId", c.id);
    const r = await fetch("/api/attachments", { method: "POST", body: fd });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setFileMsg(`The file was not accepted: ${String(d.error ?? r.status).replace(/_/g, " ").toLowerCase()}. PDF, Word or photos up to 10 MB.`);
      return false;
    }
    return true;
  }
  const [open, setOpen] = useState(false);
  const tone = c.status === "RECEIVED" ? "ok" : c.status === "OVERDUE" ? "danger" : "warn";
  return (
    <li className="rounded-md border border-[var(--line)] p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>{c.contributor}</strong> <span className="text-[var(--ink-muted)]">{KIND_LABEL[c.kind] ?? c.kind} · due {day(c.dueDate)}</span>
        </span>
        <Badge tone={tone}>{c.status === "RECEIVED" ? `received ${day(c.receivedAt)}` : c.status.toLowerCase()}</Badge>
      </div>
      {c.body && <p className="mt-1 whitespace-pre-wrap">{c.body}</p>}
      {files.length > 0 && (
        <ul className="mt-1 text-xs">
          {files.map((f) => (
            <li key={f.id}>
              <a className="underline" href={`/api/attachments/${f.id}`}>
                {f.filename}
              </a>
            </li>
          ))}
        </ul>
      )}
      {!frozen && c.status !== "RECEIVED" && (
        <div className="mt-2">
          {!open ? (
            <button className="text-xs underline" onClick={() => setOpen(true)}>
              {lead ? "Record what they sent" : "Write your contribution"}
            </button>
          ) : (
            <div className="space-y-2">
              <textarea className={`${field} w-full`} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={lead ? "Paste or summarise the contribution" : "What is going well, what is hard, and what you would like to change"} />
              <Button
                size="sm"
                disabled={!text.trim()}
                onClick={async () => {
                  if (!lead && !(await upload())) return;
                  const ok = await act({ action: "receive", contributionId: c.id, body: text }, "Saved.", lead ? "/api/reviews" : "/api/reviews/contribute");
                  if (ok) setOpen(false);
                }}
              >
                Send
              </Button>
              {!lead && (
                <label className="block text-xs">
                  Add a file (optional): <input type="file" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </label>
              )}
              {fileMsg && <p className="text-xs text-red-700">{fileMsg}</p>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function NewReview({ options, onCreate }: { options: ContributorOption[]; onCreate: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [meetingDate, setMeetingDate] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [due, setDue] = useState("");
  if (!open) return <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Set up a review</Button>;
  return (
    <Card className="space-y-2 p-3 text-sm">
      <label className="flex items-center gap-2">
        Meeting date <input type="date" className={field} value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
      </label>
      <label className="flex items-center gap-2">
        Contributions due <input type="date" className={field} value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <fieldset className="space-y-1">
        <legend className="font-medium">Ask for contributions from</legend>
        {options.map((o) => (
          <label key={o.userId} className="flex items-center gap-2">
            <input type="checkbox" checked={picked.includes(o.userId)} onChange={(e) => setPicked(e.target.checked ? [...picked, o.userId] : picked.filter((x) => x !== o.userId))} />
            {o.name} <span className="text-[var(--ink-muted)]">({KIND_LABEL[o.kind] ?? o.kind})</span>
          </label>
        ))}
        <input className={`${field} w-full`} placeholder="Others without an account, comma separated (e.g. Educational psychologist)" value={extra} onChange={(e) => setExtra(e.target.value)} />
      </fieldset>
      <Button
        size="sm"
        disabled={!meetingDate}
        onClick={async () => {
          const contributors = [
            ...options.filter((o) => picked.includes(o.userId)).map((o) => ({ name: o.name, kind: o.kind, userId: o.userId, dueDate: due || undefined })),
            ...extra.split(",").map((s) => s.trim()).filter(Boolean).map((name) => ({ name, kind: "PROFESSIONAL", dueDate: due || undefined })),
            { name: "Pupil's views", kind: "PUPIL", dueDate: due || undefined },
          ];
          if (await onCreate({ meetingDate, contributors })) setOpen(false);
        }}
      >
        Create review
      </Button>
    </Card>
  );
}

function LeadTools({ pack, options, act }: { pack: Pack; options: ContributorOption[]; act: (b: Record<string, unknown>, ok: string) => Promise<boolean> }) {
  const [mode, setMode] = useState<"postpone" | "letter" | "add" | null>(null);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [who, setWho] = useState("");
  return (
    <div className="space-y-2 border-t border-[var(--line)] pt-2">
      <div className="flex flex-wrap gap-3 text-xs">
        {pack.status !== "FROZEN" && (
          <>
            <button className="underline" onClick={() => setMode("add")}>Add contributor</button>
            <button className="underline" onClick={() => void act({ action: "freeze", packId: pack.id }, "Pack circulated. It is now fixed.")}>Circulate pack (fixes it)</button>
          </>
        )}
        <button className="underline" onClick={() => setMode("postpone")}>Move meeting</button>
        <button className="underline" onClick={() => setMode("letter")}>Record LA decision letter</button>
      </div>
      {mode === "add" && (
        <div className="flex flex-wrap gap-2">
          <select className={field} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o.userId} value={o.userId}>
                {o.name}
              </option>
            ))}
          </select>
          <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
          <Button
            size="sm"
            disabled={!who}
            onClick={() => {
              const o = options.find((x) => x.userId === who)!;
              void act({ action: "addContributor", packId: pack.id, contributor: { name: o.name, kind: o.kind, userId: o.userId, dueDate: date || undefined } }, "Added.").then(() => setMode(null));
            }}
          >
            Add
          </Button>
        </div>
      )}
      {(mode === "postpone" || mode === "letter") && (
        <div className="flex flex-wrap gap-2">
          <input type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
          {mode === "postpone" && <input className={field} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />}
          <Button
            size="sm"
            disabled={!date || (mode === "postpone" && !reason.trim())}
            onClick={() =>
              void act(mode === "postpone" ? { action: "postpone", packId: pack.id, meetingDate: date, reason } : { action: "decisionLetter", packId: pack.id, date }, "Saved.").then(() => setMode(null))
            }
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

function SnapshotView({ s }: { s: Snapshot }) {
  return (
    <details className="rounded-md border border-[var(--line)] p-2">
      <summary className="cursor-pointer font-medium">Circulated pack</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-[var(--ink-muted)]">Built from approved records only. It does not change the EHCP.</p>
        {s.provision?.map((p) => (
          <p key={p.ref}>
            <strong>{p.ref}</strong> {p.wording} ({p.frequency ?? "frequency not stated"}): delivered {p.delivered}, not delivered {p.notDelivered}
            {p.reasons.length > 0 && ` (${p.reasons.join(", ")})`}
          </p>
        ))}
        {s.outcomes?.map((o) => (
          <p key={o.ref}>
            <strong>{o.ref}</strong> {o.wording}: {o.latestRating ? `latest rating: ${ratingLabel(o.latestRating)}` : "no rating yet"}
          </p>
        ))}
        {!!s.unrecordedSessions && <p>Sessions with no record: {s.unrecordedSessions}</p>}
        {!!s.outstanding?.length && <p>Not received when circulated: {s.outstanding.join(", ")}</p>}
      </div>
    </details>
  );
}
