import Link from "next/link";
import { Card } from "@/components/ui/primitives";

const gates = [
  "G1 DPIA + DSAs signed (client DPO) — technical annex in docs/runbooks",
  "G2 Pen test — critical/high closed (evidence folder)",
  "G3 Acceptance scenarios 1–29 evidenced (npm test + e2e checklist)",
  "G4 Backup restore drill RPO≤24h RTO≤8h",
  "G5 WCAG 2.2 AA sample on My Day, log, approve, parent, import",
  "G6 GATE-LEGAL-01 rights transfer solicitor confirm",
  "G7 Support hours + status page + breach runbook",
  "G8 SENCo + LA champion staging sign-off",
];

export default function PilotPage() {
  return (
    <main className="rise-in mx-auto max-w-3xl px-6 py-12">
      <Link href="/" className="text-sm font-medium text-[var(--accent)]">
        ← Home
      </Link>
      <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[var(--ink)]">Pilot readiness gates</h1>
      <p className="mt-2 text-sm text-[var(--ink-muted)]">Mandatory before live pupil data (Solution Lock §8).</p>
      <Card className="mt-6 overflow-hidden">
        <ol className="divide-y divide-[var(--line)]">
          {gates.map((g, i) => (
            <li key={g} className="flex gap-4 px-5 py-4 text-sm">
              <span className="font-display font-semibold text-[var(--accent)]">{String(i + 1).padStart(2, "0")}</span>
              <span className="text-[var(--ink)]">{g}</span>
            </li>
          ))}
        </ol>
      </Card>
      <p className="mt-6">
        <Link href="/login" className="text-sm font-medium text-[var(--accent)]">
          Sign in to workspace →
        </Link>
      </p>
    </main>
  );
}
