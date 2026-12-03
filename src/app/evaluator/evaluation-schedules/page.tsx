import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableEmptyRow } from "@/components/ui/TableEmptyState";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getEvaluatorContext } from "@/lib/auth/server";
import { formatPositionLabel } from "@/utils/format-position-track";
import {
  formatPhilippineDay,
  formatPhilippineTime,
  philippineToday,
  shiftIsoDate,
  validIsoDate,
} from "@/utils/philippine-time";
import { ApplicantNumberLookup } from "./components/ApplicantNumberLookup";
import { ScheduleDateFilter } from "./components/ScheduleDateFilter";

type SearchParams = {
  applicantNumber?: string | string[];
  date?: string | string[];
};

export default async function EvaluationSchedulesPage({
  searchParams,
}: Readonly<{ searchParams: Promise<SearchParams> }>) {
  const evaluator = await getEvaluatorContext();
  if (!evaluator) redirect("/");

  const { applicantNumber: requestedApplicantNumber, date: requestedDate } =
    await searchParams;
  const applicantNumber =
    typeof requestedApplicantNumber === "string"
      ? requestedApplicantNumber.trim().toLocaleUpperCase()
      : "";
  const validApplicantNumber = /^APP-\d{4,}$/.test(applicantNumber);
  const today = philippineToday();
  const date =
    typeof requestedDate === "string" && validIsoDate(requestedDate)
      ? requestedDate
      : today;
  const nextDate = shiftIsoDate(date, 1);

  const { data: scheduledRows, error: scheduleError } = await evaluator.supabase
    .from("applications")
    .select("id, job_id, scheduled_assessment_at")
    .eq("assigned_evaluator_id", evaluator.user.id)
    .eq("status", "ASSESSMENT_SCHEDULED")
    .gte("scheduled_assessment_at", `${date}T00:00:00+08:00`)
    .lt("scheduled_assessment_at", `${nextDate}T00:00:00+08:00`)
    .order("scheduled_assessment_at", { ascending: true });
  const scheduledIds = (scheduledRows ?? []).map((row) => row.id);

  const [scheduledApplicantsResult, applicationsResult] = await Promise.all([
    scheduledIds.length
      ? evaluator.supabase
          .from("v_anonymized_applicants")
          .select(
            "application_id, applicant_number, application_status, job_id, position_title, position_track",
          )
          .in("application_id", scheduledIds)
      : Promise.resolve({ data: [], error: null }),
    validApplicantNumber
      ? evaluator.supabase
          .from("v_anonymized_applicants")
          .select(
            "application_id, applicant_number, application_status, job_id, position_title, position_track, applied_at",
          )
          .eq("applicant_number", applicantNumber)
          .order("applied_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const applications = applicationsResult.data ?? [];
  if (validApplicantNumber && !applicationsResult.error && applications.length === 1) {
    redirect(`/evaluator/applications/${applications[0].application_id}`);
  }

  const jobIds = [
    ...new Set([
      ...(scheduledRows ?? []).map((row) => row.job_id),
      ...applications.map((application) => application.job_id),
    ]),
  ];
  const jobsResult = jobIds.length
    ? await evaluator.supabase
        .from("job_postings")
        .select("id, title")
        .in("id", jobIds)
    : { data: [], error: null };

  const scheduledApplicantById = new Map(
    (scheduledApplicantsResult.data ?? []).map((row) => [
      row.application_id,
      row,
    ]),
  );
  const jobById = new Map(
    (jobsResult.data ?? []).map((job) => [job.id, job.title]),
  );
  const assessmentSchedule = (scheduledRows ?? []).flatMap((row) => {
    const applicant = scheduledApplicantById.get(row.id);
    return applicant ? [{ ...row, applicant }] : [];
  });
  const lookupUnavailable = Boolean(
    applicationsResult.error || jobsResult.error,
  );

  return (
    <>
      <PageHeader
        description="View existing assessment schedules, or look up a walk-in applicant by their number."
        eyebrow="Evaluator workspace"
        title="Evaluation schedules"
      />
      <ApplicantNumberLookup initialApplicantNumber={applicantNumber} />

      {applicantNumber && !validApplicantNumber && (
        <p className="mt-4 text-sm text-danger" role="alert">
          Enter an applicant number such as APP-0001.
        </p>
      )}
      {validApplicantNumber && lookupUnavailable && (
        <p className="mt-4 text-sm text-danger" role="alert">
          Applicant details could not be loaded. Refresh the page and try again.
        </p>
      )}
      {validApplicantNumber &&
        !lookupUnavailable &&
        applications.length === 0 && (
          <EmptyState
            compact
            description="Check the applicant number and confirm the application is assigned to your school."
            title="No assigned applications found"
          />
        )}
      {validApplicantNumber &&
        !lookupUnavailable &&
        applications.length > 1 && (
          <section className="mt-5 rounded-lg border border-line bg-panel p-5">
            <h2 className="font-semibold text-ink">
              Select an application for {applicantNumber}
            </h2>
            <p className="mt-1 text-sm text-muted">
              These are the applications assigned to your school account.
            </p>
            <ul className="mt-3 divide-y divide-line-subtle">
              {applications.map((application) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                  key={application.application_id}
                >
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {jobById.get(application.job_id) ??
                        "Job posting unavailable"}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {application.position_title
                        ? formatPositionLabel(
                            application.position_title,
                            application.position_track ?? "",
                          )
                        : "Position not recorded"}
                    </p>
                    <div className="mt-2">
                      <WorkflowStatusTag status={application.application_status} />
                    </div>
                  </div>
                  <Link
                    className="inline-flex min-h-11 items-center rounded-sm bg-primary px-3 text-sm font-semibold text-on-primary hover:bg-primary-dark"
                    href={`/evaluator/applications/${application.application_id}`}
                  >
                    Open application review
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

      <section
        aria-labelledby="schedule-heading"
        className="mt-5 overflow-hidden rounded-lg border border-line bg-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle p-5 sm:px-6">
          <div>
            <h2 className="font-semibold text-ink" id="schedule-heading">
              Scheduled applicants
            </h2>
            <p className="mt-1 text-sm text-muted">
              {formatPhilippineDay(date)} · {assessmentSchedule.length}{" "}
              {assessmentSchedule.length === 1 ? "applicant" : "applicants"}
            </p>
          </div>
          <ScheduleDateFilter
            applicantNumber={applicantNumber || undefined}
            date={date}
          />
        </div>
        {scheduleError || scheduledApplicantsResult.error || jobsResult.error ? (
          <p className="p-5 text-sm text-danger" role="alert">
            The assessment schedule could not be loaded. Refresh and try again.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-panel-muted text-sm font-semibold text-ink">
                <tr>
                  <th className="px-5 py-3" scope="col">
                    Time
                  </th>
                  <th className="px-5 py-3" scope="col">
                    Applicant
                  </th>
                  <th className="px-5 py-3" scope="col">
                    Position / job
                  </th>
                  <th className="px-5 py-3" scope="col">
                    Status
                  </th>
                  <th className="px-5 py-3 text-right" scope="col">
                    Application
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {assessmentSchedule.length === 0 ? (
                  <TableEmptyRow
                    colSpan={5}
                    description="Use applicant lookup above to open an application for an on-site review."
                    title="No applicants scheduled for this day"
                  />
                ) : (
                  assessmentSchedule.map((row) => (
                    <tr className="hover:bg-panel-muted/60" key={row.id}>
                      <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums text-ink">
                        {row.scheduled_assessment_at
                          ? formatPhilippineTime(row.scheduled_assessment_at)
                          : "—"}
                      </td>
                      <td className="px-5 py-4 font-semibold text-ink">
                        {row.applicant.applicant_number}
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-medium text-ink">
                          {row.applicant.position_title ?? "Position not recorded"}
                        </p>
                        <p className="mt-1 text-xs text-muted">
                          {jobById.get(row.job_id) ?? "Job posting unavailable"}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <WorkflowStatusTag
                          status={row.applicant.application_status}
                        />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          className="inline-flex min-h-11 items-center rounded-sm bg-primary px-3 text-sm font-semibold text-on-primary hover:bg-primary-dark"
                          href={`/evaluator/applications/${row.id}`}
                        >
                          Open review
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
