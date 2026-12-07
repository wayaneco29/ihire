import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getSuperAdminContext } from "@/lib/auth/server";
import { RoleAccessManager } from "./RoleAccessManager";

export default async function AdminRoleAccessPage() {
  const admin = await getSuperAdminContext();
  if (!admin) redirect("/");

  const { data: accounts, error } = await admin.supabase
    .from("v_super_admin_role_accounts")
    .select("profile_id, email, default_role, roles")
    .order("email");

  if (error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the account directory again."
        title="Account roles unavailable"
      />
    );
  }

  return (
    <>
      <PageHeader
        description="Grant or remove workspace roles for existing accounts. Each account keeps at least one role, and its default workspace follows its remaining roles."
        eyebrow="Super Admin"
        title="Account roles"
      />
      <div className="mt-6 rounded-lg border border-primary/15 bg-primary/5 p-4 text-sm leading-6 text-muted">
        Accounts may hold more than one role. DepEd employees can access Ranking Up applications with the DepEd employee role; remove their evaluator assignment before removing that role. HR assigns one evaluator to each school from the school directory.
      </div>
      <div className="mt-5">
        <RoleAccessManager accounts={accounts ?? []} currentProfileId={admin.user.id} />
      </div>
    </>
  );
}
