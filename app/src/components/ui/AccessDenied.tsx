import Link from "next/link";
import { Card } from "./primitives";

export function AccessDenied({
  homeHref = "/app",
  message = "Your role cannot open this area.",
}: {
  homeHref?: string;
  message?: string;
}) {
  return (
    <div className="rise-in mx-auto max-w-lg">
      <Card className="p-6">
        <p className="font-display text-xl font-semibold text-[var(--ink)]">Access denied</p>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">{message}</p>
        <Link href={homeHref} className="mt-4 inline-block text-sm font-medium text-[var(--accent)]">
          ← Back to your home
        </Link>
      </Card>
    </div>
  );
}
