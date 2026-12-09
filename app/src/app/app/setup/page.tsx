import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { homeForRole } from "@/lib/nav";
import { setupProgress } from "@/lib/setup-progress";
import { AccessDenied } from "@/components/ui/AccessDenied";
import { Badge, Card } from "@/components/ui/primitives";
import { ProvisionImport } from "./ui";

export default async function SetupPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!["HEADTEACHER", "SENCO", "SCHOOL_ADMIN"].includes(user.role) || !user.organisationId) {
    return <AccessDenied homeHref={homeForRole(user.role)} message="Set-up is for school leaders." />;
  }
  const steps = await setupProgress(user.organisationId);
  const done = steps.filter((s) => s.done).length;
  return (
    <div className="rise-in mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-[var(--accent)]">Getting started</p>
        <h1 className="font-display text-2xl font-semibold">School set-up</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          {done} of {steps.length} steps done. Work through them in order; each one updates as you go.
        </p>
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Card className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span>
                <strong>
                  {i + 1}. {s.title}
                </strong>{" "}
                <span className="text-[var(--ink-muted)]">
                  · {s.detail} · {s.who}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={s.done ? "ok" : "warn"}>{s.done ? "done" : "to do"}</Badge>
                <Link className="underline" href={s.href}>
                  Go
                </Link>
              </span>
            </Card>
          </li>
        ))}
      </ol>
      {user.role === "SENCO" && <ProvisionImport />}
    </div>
  );
}
