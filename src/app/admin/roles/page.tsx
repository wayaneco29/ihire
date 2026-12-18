import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getSuperAdminContext } from "@/lib/auth/server";
import { RoleAccessManager } from "./RoleAccessManager";

export const metadata = createPageMetadata(
  "Account roles",
  "Manage account roles and recruitment workspace access.",
);

export default async function AdminRoleAccessPage() {
  const admin = await getSuperAdminContext();
  if (!admin) redirect("/");

  const { data: accounts, error } = await admin.supabase
    .from("v_super_admin_role_accounts")
    .select("profile_id, email, default_role, roles, is_active")
    .order("email");

  if (error) {
    return (
      <AppShell><EmptyState
        description="Refresh the page to try loading the account directory again."
        title="Account roles unavailable"
      /></AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        description="Grant or remove workspace roles for existing accounts. Each account keeps at least one role, and its default workspace follows its remaining roles."
        eyebrow="Super Admin"
        title="Account roles"
      />
      <div className="mt-6 rounded-lg border border-primary/15 bg-primary/5 p-4 text-sm leading-6 text-muted">
        Accounts may hold more than one global role. HR assigns one School Head to each school; School Heads manage the school-scoped reviewer and scorer roster from their school workspace.
      </div>
      <div className="mt-5">
        <RoleAccessManager accounts={accounts ?? []} currentProfileId={admin.user.id} />
      </div>
    </AppShell>
  );
}
