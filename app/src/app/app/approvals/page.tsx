import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canApprove } from "@/lib/rbac";
import { homeForRole } from "@/lib/nav";
import { AccessDenied } from "@/components/ui/AccessDenied";
import { Card, EmptyState } from "@/components/ui/primitives";
import { ApproveButtons } from "./ui";

export default async function ApprovalsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canApprove(user.role)) {
    return (
      <AccessDenied
        homeHref={homeForRole(user.role)}
        message="Only SENCo and Headteacher can approve delivery records."
      />
    );
  }
  const rows = await prisma.deliveryRecord.findMany({
    // Own school only; a user with no school sees nothing (never every tenant's queue).
    where: { approvalStatus: "SUBMITTED", tenantId: user.organisationId ?? "__none__" },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return (
    <div className="rise-in mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-sm font-medium text-[var(--accent)]">Quality</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Approval queue</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">Approve before family visibility.</p>
      </div>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Card className="p-4">
                <p className="font-medium">
                  {r.status}
                  {r.note ? ` · ${r.note}` : " · simple log"}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-faint)]">{new Date(r.createdAt).toLocaleString("en-GB")}</p>
                <ApproveButtons id={r.id} />
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nothing awaiting approval" body="Submitted delivery logs will appear here." />
      )}
    </div>
  );
}
