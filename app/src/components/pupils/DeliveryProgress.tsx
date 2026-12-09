import { Card } from "@/components/ui/primitives";

type Summary = {
  delivery: { delivered: number; notDelivered: { SCHOOL: number; EXTERNAL: number; PUPIL: number; CLOSURE: number }; noRecord: number | null };
  progress: { ref: string; latest: string | null; ratedAt: Date | null; ratings: number }[];
};
const nice = (s: string) => s.replace(/_/g, " ").toLowerCase();

/** G3: what was provided, shown separately from how the pupil is progressing. */
export function DeliveryProgress({ summary }: { summary: Summary }) {
  const d = summary.delivery;
  const rows: [string, number | null][] = [
    ["Delivered", d.delivered],
    ["Not delivered: school reasons", d.notDelivered.SCHOOL],
    ["Not provided by an outside service", d.notDelivered.EXTERNAL],
    ["Pupil absent or unable", d.notDelivered.PUPIL],
    ["School closed", d.notDelivered.CLOSURE],
    ["No record yet", d.noRecord],
  ];
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-display text-lg font-semibold">Delivery</h2>
        <p className="text-xs text-[var(--ink-muted)]">Sessions under the current plan. This shows what was provided, not how well the pupil is doing.</p>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          {rows
            .filter(([, v]) => v !== null)
            .map(([l, v]) => (
              <div key={l} className="contents">
                <dt>{l}</dt>
                <dd className="text-right font-semibold">{v}</dd>
              </div>
            ))}
        </dl>
      </Card>
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-display text-lg font-semibold">Progress</h2>
        <p className="text-xs text-[var(--ink-muted)]">Latest approved rating for each outcome, each backed by evidence.</p>
        {summary.progress.length ? (
          <ul className="space-y-1">
            {summary.progress.map((p) => (
              <li key={p.ref} className="flex justify-between gap-2">
                <span className="font-medium">{p.ref}</span>
                <span className="text-[var(--ink-muted)]">
                  {p.latest ? `${nice(p.latest)} (${new Date(p.ratedAt!).toLocaleDateString("en-GB")})` : "not rated yet"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--ink-muted)]">No outcomes on the current plan.</p>
        )}
      </Card>
    </div>
  );
}
