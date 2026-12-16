import { createPageMetadata } from "@/lib/metadata";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { TableEmptyState } from "@/components/ui/TableEmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getApplicantContext } from "@/lib/auth/server";
import { JobListClient } from "./components/JobListClient";
import { getJobDescriptionText } from "@/utils/job-description";

export const metadata = createPageMetadata(
  "Browse jobs",
  "Browse available positions and application requirements in the Division of Southern Leyte.",
);

export default async function ApplicantJobsPage() {
  await connection();

  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");

  const [postingsResult, applicationsResult] = await Promise.all([
    applicant.supabase
      .from("job_postings")
      .select(
        "id, title, description, requirements, requirements_items, slots, deadline, status",
      )
      .order("created_at", { ascending: false }),
    applicant.supabase
      .from("applications")
      .select("job_id")
      .eq("applicant_id", applicant.applicant.id),
  ]);

  // This is request-time data, after connection() opts out of prerendering.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  const applicationCounts = new Map<string, number>();
  for (const application of applicationsResult.data ?? []) {
    applicationCounts.set(
      application.job_id,
      (applicationCounts.get(application.job_id) ?? 0) + 1,
    );
  }
  const jobs = (postingsResult.data ?? []).map((posting) => {
    const applicationCount = applicationCounts.get(posting.id) ?? 0;
    return {
      ...posting,
      description: getJobDescriptionText(posting.description),
      applied: applicationCount > 0,
      applicationCount,
    };
  });
  return (
    <>
      <PageHeader
        description="Find hiring postings and apply to the positions you qualify for."
        title="Browse jobs"
      />
      {postingsResult.error ? (
        <div
          className="mt-7 rounded-sm border border-danger/20 bg-danger/10 p-5 text-sm text-danger"
          role="alert"
        >
          Job postings could not be loaded right now. Please refresh and try
          again.
        </div>
      ) : applicationsResult.error ? (
        <div
          className="mt-7 rounded-sm border border-danger/20 bg-danger/10 p-5 text-sm text-danger"
          role="alert"
        >
          Your application status could not be checked, so jobs cannot be shown
          safely right now. Please refresh and try again.
        </div>
      ) : jobs.length ? (
        <JobListClient jobs={jobs} nowMs={nowMs} />
      ) : (
        <div className="mt-7 overflow-hidden rounded-xl border border-line bg-panel">
          <TableEmptyState
            description="Check back later for new opportunities."
            title="No open postings right now"
          />
        </div>
      )}
    </>
  );
}
