import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { ApplicationProgress } from "@/components/ui/ApplicationProgress";
import { StatusTag } from "@/components/ui/StatusTag";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { formatDate } from "@/utils/format-date";
import { formatPhilippineDateTime } from "@/utils/philippine-time";

export type ApplicantApplication = {
  id: string;
  jobId: string;
  status: string;
  applied_at: string;
  scheduled_assessment_at: string | null;
  jobTitle: string;
  positionLabel: string;
};

export function ApplicationList({
  applications,
}: {
  applications: ApplicantApplication[];
}) {
  const scheduledAssessments = applications
    .filter(
      (
        application,
      ): application is ApplicantApplication & {
        scheduled_assessment_at: string;
      } =>
        application.status === "ASSESSMENT_SCHEDULED" &&
        typeof application.scheduled_assessment_at === "string",
    )
    .map((application) => ({
      ...application,
      scheduledTime: Date.parse(application.scheduled_assessment_at),
    }))
    .filter((application) => Number.isFinite(application.scheduledTime))
    .sort((left, right) => left.scheduledTime - right.scheduledTime);
  const applicationGroups = new Map<string, ApplicantApplication[]>();
  for (const application of applications) {
    const group = applicationGroups.get(application.jobId) ?? [];
    group.push(application);
    applicationGroups.set(application.jobId, group);
  }
  const sortedApplicationGroups = [...applicationGroups.entries()]
    .map(([jobId, group]) => ({
      jobId,
      jobTitle: group[0]?.jobTitle ?? "Job posting",
      applications: [...group].sort((left, right) =>
        right.applied_at.localeCompare(left.applied_at),
      ),
    }))
    .sort((left, right) =>
      right.applications[0]!.applied_at.localeCompare(
        left.applications[0]!.applied_at,
      ),
    );

  if (!applications.length) {
    return (
      <div className="mt-6">
        <EmptyState
          className="rounded-sm bg-panel"
          action={
            <Link
              className="inline-flex min-h-11 items-center rounded-sm bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-dark"
              href="/applicant/jobs"
            >
              Browse open jobs
            </Link>
          }
          description="When you apply to an open position, its progress and latest status will appear here."
          title="No applications yet"
        />
      </div>
    );
  }

  return (
    <>
      {scheduledAssessments.length > 0 && (
        <section aria-label="Assessment schedules" className="mt-6 grid gap-3">
          {scheduledAssessments.map((assessment) => (
            <div
              className="flex flex-col gap-3 rounded-sm border border-warning/30 border-l-4 border-l-warning bg-warning/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              key={assessment.id}
            >
              <div className="min-w-0">
                <h2 className="font-semibold text-warning">
                  Assessment scheduled
                </h2>
                <p className="mt-1 text-sm text-ink">
                  {assessment.jobTitle} · {assessment.positionLabel}
                </p>
                <time
                  className="mt-1 block text-sm text-ink"
                  dateTime={assessment.scheduled_assessment_at}
                >
                  {formatPhilippineDateTime(assessment.scheduled_assessment_at)}
                </time>
              </div>
              <Link
                className="inline-flex min-h-11 shrink-0 items-center rounded-sm text-sm font-semibold text-warning underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warning"
                href={`/applicant/applications/${assessment.id}`}
              >
                View assessment details
              </Link>
            </div>
          ))}
        </section>
      )}
      <section aria-label="All applications" className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
          <h2 className="font-semibold text-ink">All applications</h2>
          <p className="text-xs text-muted">Newest first</p>
        </div>
        <ul className="mt-3 grid gap-4">
          {sortedApplicationGroups.map((group) => (
            <li
              className="overflow-hidden rounded-sm border border-line border-l-2 border-l-primary bg-panel shadow-none"
              key={group.jobId}
            >
              <div className="border-b border-line-subtle px-4 py-4 sm:px-5">
                <h3 className="font-semibold text-primary">{group.jobTitle}</h3>
                <p className="mt-1 text-xs text-muted">
                  {group.applications.length}{" "}
                  {group.applications.length === 1
                    ? "position applied for"
                    : "positions applied for"}
                </p>
              </div>
              <ul className="divide-y divide-line-subtle">
                {group.applications.map((application) => (
                  <li className="px-4 py-3 sm:px-5" key={application.id}>
                    <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(11rem,1fr)_minmax(0,1.5fr)_8rem_4rem]">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {application.positionLabel}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Submitted{" "}
                          <time dateTime={application.applied_at}>
                            {formatDate(application.applied_at, "MMM D, YYYY")}
                          </time>
                        </p>
                      </div>
                      <div className="[&>div]:mt-0">
                        <ApplicationProgress
                          status={application.status}
                          variant="segments"
                        />
                      </div>
                      <div className="flex min-h-9 items-center sm:w-32">
                        {application.status === "ASSESSMENT_SCHEDULED" &&
                          (application.scheduled_assessment_at ? (
                            <StatusTag className="border-warning/30 bg-warning/10 text-warning">
                              Assessment{" "}
                              {formatPhilippineDateTime(
                                application.scheduled_assessment_at,
                              )}
                            </StatusTag>
                          ) : (
                            <p className="text-xs text-warning">
                              Assessment date to be confirmed
                            </p>
                          ))}
                        {[
                          "QUALIFIED",
                          "HIRED",
                          "NOT_QUALIFIED",
                          "NOT_SELECTED",
                          "REJECTED",
                        ].includes(application.status) && (
                          <WorkflowStatusTag status={application.status} />
                        )}
                      </div>
                      <div className="flex justify-end">
                        <Link
                          aria-label={
                            "View " +
                            application.positionLabel +
                            " application details"
                          }
                          className="inline-flex min-h-11 w-16 items-center justify-center rounded-sm px-2 text-sm font-semibold text-primary underline underline-offset-2 transition-colors hover:text-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          href={`/applicant/applications/${application.id}`}
                        >
                          View
                        </Link>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
