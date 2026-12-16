import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableEmptyRow } from "@/components/ui/TableEmptyState";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getEvaluatorContext } from "@/lib/auth/server";
import { getAllSupabaseRows } from "@/utils/supabase-pagination";
import { getNonHrApplicationStatusForDisplay } from "@/utils/non-hr-application-status";
import { formatPositionLabel } from "@/utils/format-position-track";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { ApplicantNumberLookup } from "./components/ApplicantNumberLookup";
import { JobPostingFilter } from "./components/JobPostingFilter";

type SearchParams = {
  applicantNumber?: string | string[];
  jobId?: string | string[];
};

export const metadata = createPageMetadata(
  "Assigned applicants",
  "View your assigned applicants and evaluation schedules.",
);

export default async function EvaluationSchedulesPage({
  searchParams,
}: Readonly<{ searchParams: Promise<SearchParams> }>) {
  const evaluator = await getEvaluatorContext();
  if (!evaluator) redirect("/");

  const params = await searchParams;
  const requestedApplicantNumber = params.applicantNumber;
  const applicantNumber =
    typeof requestedApplicantNumber === "string"
      ? requestedApplicantNumber.trim().toLocaleUpperCase()
      : "";
  const validApplicantNumber = /^APP-\d{4,}$/.test(applicantNumber);
  const requestedJobId =
    typeof params.jobId === "string" ? params.jobId.trim() : "";

  const assignedApplicationsResult = await getAllSupabaseRows((from, to) =>
    evaluator.supabase
      .from("applications")
      .select("id, job_id, status, applied_at", {
        count: "exact",
      })
      .eq("assigned_evaluator_id", evaluator.user.id)
      .order("applied_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );

  if (assignedApplicationsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to load applications assigned to your school."
        title="Assigned applicants unavailable"
      />
    );
  }
  const assignedApplications = assignedApplicationsResult.data ?? [];
  const ids = assignedApplications.map((application) => application.id);
  const jobIds = [...new Set(assignedApplications.map((application) => application.job_id))];
  const [applicantsResult, jobsResult] = await Promise.all([
    ids.length
      ? evaluator.supabase
          .from("v_anonymized_applicants")
          .select("application_id, applicant_number, application_status, position_title, position_track")
          .in("application_id", ids)
      : Promise.resolve({ data: [], error: null }),
    jobIds.length
      ? evaluator.supabase
          .from("job_postings")
          .select("id, title, evaluation_scheduled_at")
          .in("id", jobIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (applicantsResult.error || jobsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading anonymized applicant and job details again."
        title="Assigned applicants unavailable"
      />
    );
  }

  const applicantById = new Map(
    (applicantsResult.data ?? []).map((row) => [row.application_id, row]),
  );
  const jobById = new Map((jobsResult.data ?? []).map((row) => [row.id, row]));
  const rows = assignedApplications.flatMap((row) => {
    const applicant = applicantById.get(row.id);
    if (!applicant) return [];
    return [{
      ...row,
      applicant,
      jobTitle: jobById.get(row.job_id)?.title ?? "Job posting unavailable",
      evaluationScheduledAt:
        jobById.get(row.job_id)?.evaluation_scheduled_at ?? null,
    }];
  });
  const availableJobs = jobsResult.data ?? [];
  const selectedJobId = availableJobs.some((job) => job.id === requestedJobId)
    ? requestedJobId
    : "";
  const jobFilteredRows = selectedJobId
    ? rows.filter((row) => row.job_id === selectedJobId)
    : rows;
  const filteredRows = validApplicantNumber
    ? jobFilteredRows.filter(
        (row) => row.applicant.applicant_number === applicantNumber,
      )
    : jobFilteredRows;

  if (validApplicantNumber && filteredRows.length === 1) {
    redirect(`/evaluator/applications/${filteredRows[0].id}`);
  }

  return (
    <>
      <PageHeader
        description="View applications assigned to your school. HR sets an evaluation start for each job posting; all schools evaluating that posting follow the same date."
        eyebrow="Evaluator workspace"
        title="Assigned applicants"
      />
      <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(18rem,0.65fr)]">
        <ApplicantNumberLookup
          initialApplicantNumber={applicantNumber}
          preserveJobFilter
        />
        <JobPostingFilter
          initialJobId={selectedJobId}
          jobs={availableJobs.map((job) => ({ id: job.id, title: job.title }))}
        />
      </div>

      {applicantNumber && !validApplicantNumber && (
        <p className="mt-4 text-sm text-danger" role="alert">
          Enter an applicant number such as APP-0001.
        </p>
      )}
      {validApplicantNumber && filteredRows.length === 0 && (
        <EmptyState
          className="mt-5"
          compact
          description="Check the applicant number and confirm the application is assigned to your school."
          title="No assigned applications found"
        />
      )}

      <section className="mt-5 overflow-hidden rounded-lg border border-line bg-panel">
        <div className="border-b border-line-subtle p-5 sm:px-6">
          <h2 className="font-semibold text-ink">Applications assigned to your school</h2>
          <p className="mt-1 text-sm text-muted">
            {filteredRows.length} {filteredRows.length === 1 ? "applicant" : "applicants"}
            {validApplicantNumber ? ` matching ${applicantNumber}` : ""}
            {selectedJobId
              ? ` for ${availableJobs.find((job) => job.id === selectedJobId)?.title ?? "selected job"}`
              : ""}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-panel-muted text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Applicant</th>
                <th className="px-5 py-3 font-semibold">Position</th>
                <th className="px-5 py-3 font-semibold">Job</th>
                <th className="px-5 py-3 font-semibold">Evaluation start</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 text-right font-semibold">Application</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {filteredRows.length === 0 ? (
                <TableEmptyRow
                  colSpan={6}
                  description="New applications selected for your school will appear here."
                  title="No assigned applicants yet"
                />
              ) : (
                filteredRows.map((row) => (
                  <tr className="hover:bg-panel-muted/60" key={row.id}>
                    <td className="px-5 py-4 font-semibold text-ink">
                      {row.applicant.applicant_number}
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-ink">
                        {row.applicant.position_title
                          ? formatPositionLabel(
                              row.applicant.position_title,
                              row.applicant.position_track ?? "",
                            )
                          : "Position not recorded"}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-ink">{row.jobTitle}</td>
                    <td className="px-5 py-4 text-ink">
                      {row.evaluationScheduledAt
                        ? formatPhilippineDateTime(row.evaluationScheduledAt)
                        : "Not scheduled by HR"}
                    </td>
                    <td className="px-5 py-4">
                      <WorkflowStatusTag status={getNonHrApplicationStatusForDisplay(row.status)} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        className="inline-flex min-h-11 items-center rounded-sm bg-primary px-3 text-sm font-semibold text-on-primary hover:bg-primary-dark"
                        href={`/evaluator/applications/${row.id}`}
                      >
                        View details
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
