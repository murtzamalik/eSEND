import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { Alerts } from "./ui";

export default async function AlertsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <div className="rise-in mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-[var(--accent)]">Alerts</p>
        <h1 className="font-display text-2xl font-semibold">Your alerts</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">Alerts say what needs attention and link to it. They never contain details about a pupil.</p>
      </div>
      <Alerts />
    </div>
  );
}
