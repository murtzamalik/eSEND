import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { canManagePupils } from "@/lib/rbac";
import { homeForRole } from "@/lib/nav";
import { AccessDenied } from "@/components/ui/AccessDenied";

export default async function ImportPupilsLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!canManagePupils(user.role)) {
    return (
      <AccessDenied
        homeHref={homeForRole(user.role)}
        message="Only SENCo, School Admin or Headteacher can import pupils."
      />
    );
  }
  return children;
}
