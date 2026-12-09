"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, EmptyState } from "@/components/ui/primitives";

type PreviewRow = {
  row: number;
  legalName: string;
  preferredName?: string | null;
  dateOfBirth: string;
  upn?: string | null;
  yearGroup?: string | null;
  senStatus?: string | null;
};

type RowError = { row: number; field: string; message: string };

export default function ImportPupilsPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [errors, setErrors] = useState<RowError[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function downloadTemplate() {
    const res = await fetch("/api/pupils/template", { credentials: "include" });
    if (!res.ok) {
      setMessage("Could not download template");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "eSEND-pupil-import-template.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function validateFile(f: File) {
    setBusy(true);
    setMessage("");
    setErrors([]);
    setPreview([]);
    try {
      const fd = new FormData();
      fd.set("file", f);
      const res = await fetch("/api/pupils/import?dryRun=1", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      setPreview(data.preview || []);
      setErrors(data.errors || []);
      setMessage(data.message || "");
    } finally {
      setBusy(false);
    }
  }

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] || null;
    setFile(f);
    if (f) await validateFile(f);
  }

  async function commitImport() {
    if (!file || errors.length) return;
    setBusy(true);
    setMessage("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/pupils/import", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors || []);
        setMessage(data.message || data.error || "Import failed");
        return;
      }
      setMessage(`Imported ${data.createdCount} pupil(s)`);
      router.push("/app");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rise-in mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/app" className="text-sm font-medium text-[var(--accent)]">
          ← Pupils
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Import pupils from Excel</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {/* Caller: /app/pupils/import. APIs: template+import. User: TA visibility + per-pupil parents. */}
          One row per pupil. Use assigneeEmails so TA/Teacher can see them, and parentEmails for that
          child only (different parents unless they truly share one).
        </p>
      </div>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" onClick={() => void downloadTemplate()}>
            Download Excel template
          </Button>
          <Link
            href="/app/pupils/new"
            className="inline-flex h-10 items-center rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium"
          >
            Add single pupil
          </Link>
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-medium">Upload completed spreadsheet (.xlsx or .csv)</label>
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => void onFileChange(e)}
            className="block w-full text-sm text-[var(--ink-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--accent-soft)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[var(--accent-strong)]"
          />
        </div>
        {message && (
          <p className={`text-sm ${errors.length ? "text-rose-800" : "text-[var(--accent-strong)]"}`}>{message}</p>
        )}
      </Card>

      {errors.length > 0 && (
        <Card className="border-rose-200 bg-rose-50/50 p-4">
          <p className="font-medium text-rose-900">Validation errors</p>
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm text-rose-900">
            {errors.map((e, i) => (
              <li key={`${e.row}-${e.field}-${i}`}>
                Row {e.row || "—"} · {e.field}: {e.message}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {preview.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="border-b border-[var(--line)] px-5 py-3">
            <p className="font-medium">Preview ({preview.length})</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[var(--surface-2)] text-xs uppercase tracking-wide text-[var(--ink-faint)]">
                <tr>
                  <th className="px-4 py-2">Row</th>
                  <th className="px-4 py-2">Legal name</th>
                  <th className="px-4 py-2">DOB</th>
                  <th className="px-4 py-2">UPN</th>
                  <th className="px-4 py-2">Year</th>
                  <th className="px-4 py-2">SEN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {preview.map((p) => (
                  <tr key={p.row}>
                    <td className="px-4 py-2">{p.row}</td>
                    <td className="px-4 py-2 font-medium">{p.legalName}</td>
                    <td className="px-4 py-2">{p.dateOfBirth}</td>
                    <td className="px-4 py-2">{p.upn || "—"}</td>
                    <td className="px-4 py-2">{p.yearGroup || "—"}</td>
                    <td className="px-4 py-2">{p.senStatus || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-[var(--line)] px-5 py-4">
            <Button disabled={busy || errors.length > 0} onClick={() => void commitImport()}>
              {busy ? "Importing…" : `Import ${preview.length} pupil(s)`}
            </Button>
          </div>
        </Card>
      ) : (
        !busy && !file && (
          <EmptyState title="No file selected" body="Download the template, fill it, then upload here." />
        )
      )}
    </div>
  );
}
