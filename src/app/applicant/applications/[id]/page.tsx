import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getApplicantContext } from "@/lib/auth/server";
import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import { formatPositionLabel } from "@/utils/format-position-track";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { isDocumentComplianceRejection } from "@/utils/application-resubmission";
import { averageScore, isAutomaticCriterion } from "@/utils/scoring";
import {
  areRequiredDocumentsVerified,
  type ApplicationDocumentReviewStatus,
} from "@/utils/required-document-review";
import {
  ApplicationProvisionalTotal,
  ApplicationCriteriaPoints,
} from "@/components/application/ApplicationCriteriaPoints";
import type { ApplicationCriterionPointsRow } from "@/types/application-criterion-points";
import {
  ApplicationTimeline,
  type ApplicationEvent,
} from "./components/ApplicationTimeline";

export default async function ApplicantApplicationDetailPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: application, error } = await applicant.supabase
    .from("applications")
    .select(
      "id, job_id, position_id, school_id, pds_version_id, status, status_reason, applied_at",
    )
    .eq("id", id)
    .eq("applicant_id", applicant.applicant.id)
    .maybeSingle();

  if (error) {
    return (
      <EmptyState
        description="Refresh the page to try loading this application again."
        title="Application details unavailable"
      />
    );
  }
  if (!application) notFound();

  const specialOrder =
    application.status === "HIRED"
      ? await applicant.supabase
          .from("application_special_orders")
          .select("application_id")
          .eq("application_id", id)
          .maybeSingle()
      : null;

  const [
    { data: job },
    { data: selectedSchool, error: selectedSchoolError },
    { data: evaluations },
    { data: decision },
    { data: position, error: positionError },
    { data: postingApplications, error: postingApplicationsError },
  ] = await Promise.all([
    applicant.supabase
      .from("job_postings")
      .select("title, description, requirements, slots, deadline, status, evaluation_scheduled_at")
      .eq("id", application.job_id)
      .maybeSingle(),
    application.school_id
      ? applicant.supabase
          .from("schools")
          .select("name, school_code, district, iad")
          .eq("id", application.school_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    applicant.supabase
      .from("application_evaluations")
      .select("id, result, remarks, evaluated_at")
      .eq("application_id", application.id)
      .order("evaluated_at", { ascending: true }),
    applicant.supabase
      .from("hiring_decisions")
      .select("decision, decided_at")
      .eq("application_id", application.id)
      .maybeSingle(),
    application.position_id
      ? applicant.supabase
          .from("positions")
          .select(
            "title, base_qualification_level, base_training_increment_level, base_experience_increment_level, application_type(name)",
          )
          .eq("id", application.position_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    applicant.supabase
      .from("applications")
      .select("id, position_id, status, applied_at")
      .eq("job_id", application.job_id)
      .eq("applicant_id", applicant.applicant.id)
      .order("applied_at", { ascending: false }),
  ]);
  const evaluationScheduledAt = job?.evaluation_scheduled_at ?? null;
  const showEvaluationScheduleNotice =
    evaluationScheduledAt !== null &&
    ["SUBMITTED", "UNDER_EVALUATION"].includes(application.status);

  if (positionError) {
    return (
      <EmptyState
        description="Refresh the page to try loading this application again."
        title="Application details unavailable"
      />
    );
  }

  const positionApplicationRows = postingApplications ?? [];
  const appliedPositionIds = [
    ...new Set(
      positionApplicationRows
        .map((item) => item.position_id)
        .filter((positionId): positionId is string => positionId !== null),
    ),
  ];
  const { data: appliedPositions, error: appliedPositionsError } =
    appliedPositionIds.length
      ? await applicant.supabase
          .from("positions")
          .select("id, title, application_type(name)")
          .in("id", appliedPositionIds)
      : { data: [], error: null };
  const appliedPositionById = new Map(
    (appliedPositions ?? []).map((item) => [
      item.id,
      formatPositionLabel(item.title, item.application_type?.name ?? ""),
    ]),
  );

  // Use request time to avoid relying on a stale server process clock value.
  // eslint-disable-next-line react-hooks/purity
  const requestNowMs = Date.now();
  const canResubmit =
    isDocumentComplianceRejection(
      application.status,
      application.status_reason,
    ) &&
    job !== null &&
    job.status === "OPEN" &&
    (!job.deadline || Date.parse(job.deadline) > requestNowMs);

  const { data: jobPositions, error: jobPositionError } =
    await applicant.supabase
      .from("job_posting_positions")
      .select("position_id, weight_profile_id")
      .eq("job_id", application.job_id);
  const linkedPositionIds = (jobPositions ?? []).map(
    (jobPosition) => jobPosition.position_id,
  );
  const resolvedPositionId =
    application.position_id ??
    (linkedPositionIds.length === 1 ? linkedPositionIds[0] : null);
  let resolvedPosition = position;
  if (application.position_id === null && resolvedPositionId) {
    const resolvedPositionResult = await applicant.supabase
      .from("positions")
      .select(
        "id, title, base_qualification_level, base_training_increment_level, base_experience_increment_level, application_type(name)",
      )
      .eq("id", resolvedPositionId)
      .maybeSingle();
    resolvedPosition = resolvedPositionResult.data;
  }
  const jobPosition = jobPositions?.find(
    (jobPosition) => jobPosition.position_id === resolvedPositionId,
  );
  let criteriaUnavailable = Boolean(jobPositionError || !jobPosition);
  const criteriaUnavailableMessage = jobPositionError
    ? "Criteria points are unavailable right now. Refresh the page to try again."
    : application.position_id === null && linkedPositionIds.length > 1
      ? "The position was not saved with this application. Please contact HR to verify it; you do not need to reapply."
      : jobPositions?.length
        ? "The saved position is no longer linked to this job. Contact HR to confirm the scoring profile."
        : "This job has no scoring profile configured yet. Contact HR for assistance.";
  let criteriaRows: ApplicationCriterionPointsRow[] = [];
  if (!criteriaUnavailable && jobPosition) {
    const weightsResult = await applicant.supabase
      .from("position_criterion_weights")
      .select("criterion_id, points")
      .eq("profile_id", jobPosition.weight_profile_id);
    if (weightsResult.error) {
      criteriaUnavailable = true;
    } else {
      const weights = weightsResult.data ?? [];
      const criterionIds = weights.map((weight) => weight.criterion_id);
      const [
        criteriaResult,
        ratersResult,
        requiredTypesResult,
        documentsResult,
      ] = await Promise.all([
        criterionIds.length
          ? applicant.supabase
              .from("position_criteria")
              .select("id, criterion_key, title, display_order")
              .in("id", criterionIds)
              .order("display_order")
          : Promise.resolve({ data: [], error: null }),
        applicant.supabase
          .from("v_application_criterion_raters")
          .select("criterion_id, criterion_key, school_role, scorer_name, points, submitted_at")
          .eq("application_id", application.id),
        applicant.supabase
          .from("document_types")
          .select("id, name")
          .eq("is_required", true),
        applicant.supabase
          .from("documents")
          .select("id, document_type_id, status, uploaded_at, version")
          .eq("applicant_id", applicant.applicant.id)
          .order("version", { ascending: false }),
      ]);
      if (
        criteriaResult.error ||
        ratersResult.error ||
        requiredTypesResult.error ||
        documentsResult.error
      ) {
        criteriaUnavailable = true;
      } else {
        const weightsByCriterion = new Map(
          weights.map((weight) => [weight.criterion_id, weight.points]),
        );
        const ratersByCriterion = new Map<string, NonNullable<typeof ratersResult.data>>();
        for (const rater of ratersResult.data ?? []) {
          const current = ratersByCriterion.get(rater.criterion_id) ?? [];
          current.push(rater);
          ratersByCriterion.set(rater.criterion_id, current);
        }
        const applicationScoringComplete = [
          "ASSESSMENT_SCORED", "QUALIFIED", "NOT_QUALIFIED", "HIRED", "NOT_SELECTED", "REJECTED",
        ].includes(application.status);
        const documentTypeNames = new Map(
          (requiredTypesResult.data ?? []).map((documentType) => [
            documentType.id,
            documentType.name,
          ]),
        );
        const requiredDocuments = (requiredTypesResult.data ?? []).map(
          (documentType) => ({ name: documentType.name }),
        );
        const reviewableDocuments: ApplicationDocumentReviewStatus[] = (
          documentsResult.data ?? []
        ).flatMap((document) => {
          const documentType = documentTypeNames.get(document.document_type_id);
          return documentType
            ? [{
                document_id: document.id,
                document_type: documentType,
                document_status: document.status,
                uploaded_at: document.uploaded_at,
                version: document.version,
              }]
            : [];
        });
        const automaticScoresPending = !areRequiredDocumentsVerified(
          requiredDocuments,
          reviewableDocuments,
        );
        const scoringResult = await applicant.supabase
          .from("v_application_scoring")
          .select(
            "criterion_key, applicant_level, minimum_level, maximum_points, points, matched_threshold",
          )
          .eq("application_id", application.id);
        if (scoringResult.error) {
          criteriaUnavailable = true;
        } else {
          const calculatedByKey = new Map(
            (scoringResult.data ?? []).map((score) => [
              score.criterion_key,
              score,
            ]),
          );
          criteriaRows = (criteriaResult.data ?? []).flatMap(
            (criterion): ApplicationCriterionPointsRow[] => {
              const maximumPoints = weightsByCriterion.get(criterion.id);
              if (maximumPoints === undefined) return [];
              if (isAutomaticCriterion(criterion.criterion_key)) {
                const score = calculatedByKey.get(criterion.criterion_key);
                const detail =
                  automaticScoresPending
                    ? "Education, training, and experience points appear after central online document review is complete."
                    : score?.applicant_level !== null &&
                        score?.applicant_level !== undefined &&
                        score.minimum_level !== null
                      ? `Applicant level ${score.applicant_level}; minimum level ${score.minimum_level}; ${score.matched_threshold === null ? "no threshold matched" : `matched the level ${score.matched_threshold} threshold`}.`
                      : "Complete the related PDS records and ensure the position requirement is configured.";
                return [
                  {
                    id: criterion.id,
                    title: criterion.title,
                    maximumPoints,
                    earnedPoints: automaticScoresPending ? null : score?.points ?? null,
                    earnedStatus:
                      automaticScoresPending || score?.points === null || score?.points === undefined
                        ? "not_scored"
                        : "scored",
                    detail,
                  },
                ];
              }
              const criterionRaters = ratersByCriterion.get(criterion.id) ?? [];
              const assignedRaters = criterionRaters.filter(
                (rater) => rater.school_role !== "LEGACY_REVIEWER",
              );
              const legacyRaters = criterionRaters.filter(
                (rater) => rater.school_role === "LEGACY_REVIEWER",
              );
              const ratersToAverage = assignedRaters.length
                ? assignedRaters
                : legacyRaters;
              const ratingsComplete =
                ratersToAverage.length > 0 &&
                ratersToAverage.every((rater) => rater.points !== null) &&
                (assignedRaters.length > 0 || applicationScoringComplete);
              const savedPoints = ratingsComplete
                ? averageScore(ratersToAverage.map((rater) => rater.points ?? 0))
                : null;
              const scoreDetail = !ratersToAverage.length
                ? "No school scorer has been assigned yet."
                : ratingsComplete
                  ? legacyRaters.length && assignedRaters.length === 0
                    ? "Final score from the preserved reviewer history."
                    : `Final average of ${ratersToAverage.length} assigned scorer rating${ratersToAverage.length === 1 ? "" : "s"}.`
                  : "The average appears after all assigned scorers submit their ratings.";
              return [
                {
                  id: criterion.id,
                  title: criterion.title,
                  maximumPoints,
                  earnedPoints: savedPoints,
                  earnedStatus: savedPoints === null ? "not_scored" : "scored",
                  detail: scoreDetail,
                },
              ];
            },
          );
        }
      }
    }
  }

  const events: ApplicationEvent[] = [
    {
      id: "submitted",
      title: "Application submitted",
      status: "SUBMITTED",
      date: application.applied_at,
      remarks: null,
    },
    ...(evaluations ?? []).map((evaluation) => ({
      id: evaluation.id,
      title: `School Head decision: ${evaluation.result.replaceAll("_", " ").toLowerCase()}`,
      status: evaluation.result,
      date: evaluation.evaluated_at,
      remarks: evaluation.remarks,
    })),
    ...(evaluationScheduledAt
      ? [
          {
            id: `assessment-schedule-${application.id}`,
            title: "Evaluation schedule set by HR",
            status: "EVALUATION_SCHEDULED",
            date: evaluationScheduledAt,
            remarks: null,
          },
        ]
      : []),
    ...(decision
      ? [
          {
            id: `decision-${application.id}`,
            title:
              decision.decision === "HIRED"
                ? "Hiring decision recorded"
                : "Application decision recorded",
            status: decision.decision,
            date: decision.decided_at,
            remarks: null,
          },
        ]
      : []),
  ];

  events.sort((left, right) => {
    if (!left.date) return right.date ? 1 : 0;
    if (!right.date) return -1;
    return left.date.localeCompare(right.date);
  });

  if (events.at(-1)?.status !== application.status) {
    events.push({
      id: `current-${application.id}`,
      title: "Current application status",
      status: application.status,
      date: null,
      remarks: null,
    });
  }

  return (
    <div className="mx-auto">
      <PageHeader
        title={job?.title ?? "Application details"}
        description="Review history and score for this application."
        backHref="/applicant/applications"
        backLabel="Your applications"
        actions={<WorkflowStatusTag status={application.status} />}
      />

      {(positionApplicationRows.length > 1 || postingApplicationsError) && (
        <section
          aria-labelledby="positions-applied-heading"
          className="mt-5 overflow-hidden rounded-md border border-line bg-panel shadow-none"
        >
          <div className="border-b border-line-subtle px-5 py-4 sm:px-6">
            <h2
              className="text-base font-semibold text-ink"
              id="positions-applied-heading"
            >
              Positions you applied for
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted">
              Each position has its own application status and review history.
            </p>
          </div>
          {postingApplicationsError || appliedPositionsError ? (
            <p className="p-5 text-sm text-muted" role="status">
              We couldn’t load every position right now. You can view all of
              your applications from the applications page.
              <Link
                className="ml-1 font-semibold text-primary underline underline-offset-2"
                href="/applicant/applications"
              >
                View all applications
              </Link>
            </p>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {positionApplicationRows.map((item) => {
                const currentApplication = item.id === application.id;
                const positionLabel = item.position_id
                  ? (appliedPositionById.get(item.position_id) ??
                    "Position unavailable")
                  : "Position not recorded";

                return (
                  <li
                    className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6 ${
                      currentApplication ? "bg-primary-light/40" : "bg-panel"
                    }`}
                    key={item.id}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{positionLabel}</p>
                      {currentApplication && (
                        <p className="mt-1 text-xs text-muted">
                          You’re viewing this application
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <WorkflowStatusTag status={item.status} />
                      {!currentApplication && (
                        <Link
                          aria-label={`View details for ${positionLabel}`}
                          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-2 hover:text-primary-dark"
                          href={`/applicant/applications/${item.id}`}
                        >
                          View details
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {showEvaluationScheduleNotice && evaluationScheduledAt && (
        <section
          aria-atomic="true"
          aria-live="polite"
          className="mt-5 flex items-start gap-4 rounded-sm border border-warning/30 bg-warning/10 p-4 sm:p-5"
          role="status"
        >
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-panel text-warning"
          >
            <CalendarDaysIcon className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink">
              Evaluation scheduled for this job posting
            </h2>
            <p className="mt-1 text-sm leading-6 text-ink">
              Every school evaluating this job follows the same schedule. The date is{" "}
              <time dateTime={evaluationScheduledAt}>
                {formatPhilippineDateTime(evaluationScheduledAt)}
              </time>.
            </p>
          </div>
        </section>
      )}

      {application.status === "REJECTED" && application.status_reason && (
        <section
          aria-labelledby="application-closed-reason"
          className="mt-5 rounded-sm border border-warning/30 bg-warning/10 p-4 sm:p-5"
        >
          <h2
            className="text-sm font-semibold text-ink"
            id="application-closed-reason"
          >
            Application update
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink">
            {application.status_reason}
          </p>
          {canResubmit && (
            <Link
              className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              href={`/applicant/jobs/${application.job_id}`}
            >
              Resubmit application
            </Link>
          )}
        </section>
      )}

      <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1.65fr)_minmax(16rem,0.8fr)] lg:gap-10">
        <div className="rounded-md border border-line bg-panel p-6 shadow-none">
          <ApplicationCriteriaPoints
            rows={criteriaRows}
            unavailable={criteriaUnavailable}
            unavailableMessage={criteriaUnavailableMessage}
          />
        </div>
        <aside className="grid gap-6 rounded-md border border-line bg-panel shadow-none">
          {application.status === "HIRED" && (
            <section className="px-6 pt-6">
              <h2 className="font-semibold text-ink">Special Order</h2>
              {specialOrder?.data ? (
                <a
                  className="mt-2 inline-block font-medium text-primary underline"
                  href={`/applicant/applications/${id}/special-order`}
                >
                  Download Special Order
                </a>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  {specialOrder?.error
                    ? "Special Order availability could not be checked. Refresh to try again."
                    : "Your Special Order will be available here once SDS saves it."}
                </p>
              )}
            </section>
          )}
          <ApplicationProvisionalTotal
            rows={criteriaRows}
            unavailable={criteriaUnavailable}
          />
          <section aria-labelledby="school-heading" className="px-6">
            <h2 className="text-xs font-medium text-muted" id="school-heading">
              School selected for this application
            </h2>
            <p className="mt-1 text-sm font-medium text-ink">
              {selectedSchoolError
                ? "School details unavailable"
                : application.school_id
                  ? selectedSchool?.name ?? "Selected school unavailable"
                  : "School not recorded"}
            </p>
            {selectedSchool && (
              <p className="mt-1 text-sm text-muted">
                {[
                  `IAD ${selectedSchool.iad}`,
                  selectedSchool.district,
                  selectedSchool.school_code
                    ? `School code ${selectedSchool.school_code}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </section>
          <section aria-labelledby="position-heading" className="px-6">
            <h2
              className="text-xs font-medium text-muted"
              id="position-heading"
            >
              Position for this application
            </h2>
            <p className="mt-1 text-sm font-medium text-ink">
              {resolvedPosition
                ? formatPositionLabel(
                    resolvedPosition.title,
                    resolvedPosition.application_type?.name ?? "",
                  )
                : resolvedPositionId
                  ? "Position unavailable"
                  : "Position not recorded"}
            </p>
            {application.position_id === null &&
              linkedPositionIds.length > 1 && (
                <p className="mt-2 text-sm text-muted" role="status">
                  This application is missing its saved position. Please contact
                  HR to verify the position on your application.
                </p>
              )}
          </section>
          <section
            aria-labelledby="status-timeline-heading"
            className="px-6 mb-6"
          >
            <div className="border-b border-line-subtle pb-4">
              <h2
                className="text-lg font-semibold tracking-tight text-ink"
                id="status-timeline-heading"
              >
                Status timeline
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                Updates as your application moves through review.
              </p>
            </div>
            <ApplicationTimeline
              currentStatus={application.status}
              events={events}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
