import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";
import { SchoolTeamManager } from "./SchoolTeamManager";

export const metadata = createPageMetadata(
  "School review team",
  "Manage school reviewers and application review assignments.",
);

export default async function SchoolTeamPage() {
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) redirect("/");
  if (!workspace.isHead) redirect("/school-work");

  const [staffResult, queueResult, assignmentResult] = await Promise.all([
    workspace.supabase
      .from("v_school_head_staff_accounts")
      .select("profile_id, email, staff_display_name, school_roles")
      .order("staff_display_name", { ascending: true }),
    workspace.supabase
      .from("v_school_application_queue")
      .select("application_id"),
    workspace.supabase
      .from("v_school_application_role_assignments")
      .select("application_id, assignee_profile_id, submitted_at")
      .is("submitted_at", null),
  ]);

  const activeApplicationIds = new Set(
    (queueResult.data ?? []).map((application) => application.application_id),
  );
  const openReviewCounts = new Map<string, number>();
  for (const assignment of assignmentResult.data ?? []) {
    if (!activeApplicationIds.has(assignment.application_id)) continue;
    openReviewCounts.set(
      assignment.assignee_profile_id,
      (openReviewCounts.get(assignment.assignee_profile_id) ?? 0) + 1,
    );
  }
  const workloadAvailable = !queueResult.error && !assignmentResult.error;
  const staff = (staffResult.data ?? []).map((account) => ({
    ...account,
    openReviewCount: workloadAvailable
      ? openReviewCounts.get(account.profile_id) ?? 0
      : null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={workspace.schoolName}
        title="School review team"
        description="Assign reviewers and scorers, check role coverage, and balance the workload."
        backHref="/school-work"
        backLabel="Assigned applications"
      />
      {staffResult.error ? (
        <EmptyState
          title="School roster unavailable"
          description="Refresh the page to load eligible school employees."
        />
      ) : (
        <SchoolTeamManager staff={staff} />
      )}
    </div>
  );
}
