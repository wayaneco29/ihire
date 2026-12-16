import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";
import type { PublicEnums } from "@/types/database-enums";
import { getNonHrApplicationStatusForDisplay } from "@/utils/non-hr-application-status";
import { SchoolWorkTable } from "./SchoolWorkTable";

export const metadata = createPageMetadata(
  "School review workload",
  "Track application reviews and pending tasks for your school.",
);

export default async function SchoolWorkPage() {
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) redirect("/");

  const { data, error } = await workspace.supabase
    .from("v_school_application_queue")
    .select(
      "application_id, applicant_number, job_title, position_title, application_status, applied_at",
    )
    .order("applied_at", { ascending: false });

  console.log(data);
  const grouped = new Map<
    string,
    {
      applicationId: string;
      applicantNumber: string;
      jobTitle: string;
      positionTitle: string | null;
      status: PublicEnums["application_status"];
      appliedAt: string;
    }
  >();
  for (const row of data ?? []) {
    const current = grouped.get(row.application_id) ?? {
      applicationId: row.application_id,
      applicantNumber: row.applicant_number,
      jobTitle: row.job_title,
      positionTitle: row.position_title,
      status: workspace.isHead ? row.application_status : getNonHrApplicationStatusForDisplay(row.application_status),
      appliedAt: row.applied_at,
    };
    grouped.set(row.application_id, current);
  }
  const applications = [...grouped.values()];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={workspace.schoolName}
        title="School review workload"
        description={
          workspace.isHead
            ? "Track assigned reviews and scoring across your school, then record the School Head decision when every score is complete."
            : "Review only the applications and school roles assigned to you."
        }
        actions={
          workspace.isHead ? (
            <Link
              className="inline-flex min-h-11 items-center rounded-sm border border-line-strong px-4 text-sm font-semibold text-primary hover:bg-panel-muted"
              href="/school-work/team"
            >
              Manage school roles
            </Link>
          ) : undefined
        }
      />
      {error ? (
        <EmptyState
          title="Review workload unavailable"
          description="Refresh the page to load applications assigned to your school roles."
        />
      ) : (
        <SchoolWorkTable
          applications={applications}
          isHead={workspace.isHead}
        />
      )}
    </div>
  );
}
