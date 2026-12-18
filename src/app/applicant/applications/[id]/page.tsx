import { ApplicationOverview } from "./components/ApplicationOverview";
import { createPageMetadata } from "@/lib/metadata";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getApplicantContext } from "@/lib/auth/server";
import { formatPositionLabel } from "@/utils/format-position-track";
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

export const metadata = createPageMetadata(
  "My application details",
  "Review your application status, submitted documents, and evaluation progress.",
);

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
      "id, job_id, position_id, school_id, assessment_destination, pds_version_id, status, status_reason, applied_at",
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
  const pdsVersionResult = await applicant.supabase.from("pds_versions")
    .select("version_no").eq("id", application.pds_version_id).maybeSingle();
  const evidenceResult = await applicant.supabase.from("application_document_evidence")
    .select("document_type_id, document_id, captured_at")
    .eq("application_id", application.id);
  const evidenceTypeIds = (evidenceResult.data ?? []).map((item) => item.document_type_id);
  const evidenceDocumentIds = (evidenceResult.data ?? []).map((item) => item.document_id);
  const [evidenceTypesResult, evidenceDocumentsResult] = await Promise.all([
    evidenceTypeIds.length ? applicant.supabase.from("document_types").select("id, name").in("id", evidenceTypeIds) : Promise.resolve({ data: [], error: null }),
    evidenceDocumentIds.length ? applicant.supabase.from("documents").select("id, version, status").in("id", evidenceDocumentIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const evidenceTypeNames = new Map((evidenceTypesResult.data ?? []).map((item) => [item.id, item.name]));
  const evidenceDocuments = new Map((evidenceDocumentsResult.data ?? []).map((item) => [item.id, item]));

  const specialOrder =
    application.status === "HIRED"
      ? await applicant.supabase
          .from("application_special_orders")
          .select("application_id")
          .eq("application_id", id)
          .maybeSingle()
      : null;

  const [
    { data: job, error: jobError },
    { data: selectedSchool, error: selectedSchoolError },
    { data: evaluations, error: evaluationsError },
    { data: decision, error: decisionError },
    { data: position, error: positionError },
    { data: postingApplications, error: postingApplicationsError },
    { data: divisionResult, error: divisionResultError },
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
    application.assessment_destination === "DIVISION_OFFICE"
      ? applicant.supabase.from("division_assessment_results")
          .select("result, remarks, finalized_at").eq("application_id", application.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const evaluationScheduledAt = job?.evaluation_scheduled_at ?? null;

  if (positionError || jobError || evaluationsError || decisionError || divisionResultError) {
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
        divisionScoresResult,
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
        application.assessment_destination === "DIVISION_OFFICE"
          ? applicant.supabase.from("division_criterion_scores")
              .select("criterion_id, points, remarks").eq("application_id", application.id)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (
        criteriaResult.error ||
        ratersResult.error ||
        requiredTypesResult.error ||
        documentsResult.error || divisionScoresResult.error
      ) {
        criteriaUnavailable = true;
      } else {
        const weightsByCriterion = new Map(
          weights.map((weight) => [weight.criterion_id, weight.points]),
        );
        const divisionScoresByCriterion = new Map((divisionScoresResult.data ?? []).map((score) => [score.criterion_id, score]));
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
              if (application.assessment_destination === "DIVISION_OFFICE") {
                const score = divisionScoresByCriterion.get(criterion.id);
                return [{ id: criterion.id, title: criterion.title, maximumPoints,
                  earnedPoints: score?.points ?? null,
                  earnedStatus: score ? "scored" : "not_scored",
                  detail: score?.remarks || "Awaiting Division Office scoring." }];
              }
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
      title: `${application.assessment_destination === "DIVISION_OFFICE" ? "Assessment" : "School Head"} decision: ${evaluation.result.replaceAll("_", " ").toLowerCase()}`,
      status: evaluation.result,
      date: evaluation.evaluated_at,
      remarks: evaluation.remarks,
    })),
    ...(divisionResult ? [{ id: `division-result-${application.id}`,
      title: `Division Office result: ${divisionResult.result.replaceAll("_", " ").toLowerCase()}`,
      status: divisionResult.result, date: divisionResult.finalized_at,
      remarks: divisionResult.remarks }] : []),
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

  const positionLabel = resolvedPosition
    ? formatPositionLabel(resolvedPosition.title, resolvedPosition.application_type?.name ?? "")
    : resolvedPositionId ? "Position unavailable" : "Position not recorded";
  const schoolLabel = selectedSchoolError
    ? "School details unavailable"
    : application.school_id ? selectedSchool?.name ?? "Selected school unavailable" : "School not recorded";
  const scoresComplete = !criteriaUnavailable && criteriaRows.length > 0 &&
    criteriaRows.every((row) => row.earnedStatus === "scored" && row.earnedPoints !== null);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={job?.title ?? "Application details"}
        description="Your latest status, next steps, and evaluation record."
        backHref="/applicant/applications"
        backLabel="Your applications"
      />
      <ApplicationOverview
        applicationId={application.id}
        jobId={application.job_id}
        status={application.status}
        reason={application.status_reason}
        position={positionLabel}
        destination={application.assessment_destination === "DIVISION_OFFICE" ? "Division Office" : schoolLabel}
        destinationLabel={application.assessment_destination === "DIVISION_OFFICE" ? "Assessment destination" : "Selected school"}
        divisionOffice={application.assessment_destination === "DIVISION_OFFICE"}
        destinationDetails={selectedSchool ? [
          selectedSchool.district,
          "IAD " + selectedSchool.iad,
          selectedSchool.school_code ? "School code " + selectedSchool.school_code : null,
        ].filter(Boolean).join(" / ") : null}
        appliedAt={application.applied_at}
        evaluationAt={evaluationScheduledAt}
        nowMs={requestNowMs}
        canResubmit={canResubmit}
        specialOrder={specialOrder?.error ? "unavailable" : specialOrder?.data ? "available" : "pending"}
      />
      <section className="mt-4 rounded-xl border border-line bg-panel p-5" aria-labelledby="submitted-evidence-heading">
        <h2 id="submitted-evidence-heading" className="font-semibold text-ink">Submitted records for this application</h2>
        <p className="mt-2 text-sm text-muted">Personal Data Sheet: {pdsVersionResult.error ? "Unavailable" : pdsVersionResult.data ? `Version ${pdsVersionResult.data.version_no}` : "Version unavailable"}</p>
        {evidenceResult.error || evidenceTypesResult.error || evidenceDocumentsResult.error
          ? <p className="mt-2 text-sm text-muted">Submitted document details are unavailable. Refresh to try again.</p>
          : evidenceResult.data?.length
            ? <ul className="mt-3 divide-y divide-line-subtle">{evidenceResult.data.map((item) => <li className="flex flex-wrap justify-between gap-2 py-2 text-sm" key={item.document_type_id}><span>{evidenceTypeNames.get(item.document_type_id) ?? "Document"}</span><span className="text-muted">Version {evidenceDocuments.get(item.document_id)?.version ?? "unavailable"}</span></li>)}</ul>
            : <p className="mt-2 text-sm text-muted">No document version record is available for this application.</p>}
        <p className="mt-2 text-xs text-muted">A later upload for another application does not change these attached versions.</p>
      </section>
      {application.position_id === null && linkedPositionIds.length > 1 && (
        <p className="mt-4 rounded-lg border border-line bg-panel p-4 text-sm text-muted" role="status">
          This application is missing its saved position. Please contact HR to verify it; you do not need to reapply.
        </p>
      )}
      <nav aria-label="Application sections" className="mt-5 flex flex-wrap gap-2">
        <a className="inline-flex min-h-11 items-center rounded-full border border-line bg-panel px-4 text-sm font-medium text-ink hover:border-primary focus-visible:outline-2 focus-visible:outline-primary" href="#application-scores">Evaluation scores</a>
        <a className="inline-flex min-h-11 items-center rounded-full border border-line bg-panel px-4 text-sm font-medium text-ink hover:border-primary focus-visible:outline-2 focus-visible:outline-primary" href="#status-timeline-heading">Application history</a>
        <Link className="inline-flex min-h-11 items-center rounded-full border border-line bg-panel px-4 text-sm font-medium text-ink hover:border-primary focus-visible:outline-2 focus-visible:outline-primary" href={"/applicant/jobs/" + application.job_id}>View job posting</Link>
      </nav>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section id="application-scores" aria-label="Evaluation scores" className="scroll-mt-24 overflow-hidden rounded-xl border border-line bg-panel">
          <ApplicationProvisionalTotal
            rows={criteriaRows}
            unavailable={criteriaUnavailable}
            title={scoresComplete ? "Recorded total" : "Provisional total"}
            note={scoresComplete
              ? "These are the points currently recorded for this application. Your application status shows the decision."
              : "Only scored criteria are included. Pending criteria are not final zero scores; this total can change as review continues."}
          />
          <div className="p-5 sm:p-6">
            <ApplicationCriteriaPoints
              rows={criteriaRows}
              unavailable={criteriaUnavailable}
              unavailableMessage={criteriaUnavailableMessage}
              description="See the recorded points for each criterion. Items awaiting review are marked as not scored yet."
            />
          </div>
        </section>
        <section aria-labelledby="status-timeline-heading" className="rounded-xl border border-line bg-panel p-5 sm:p-6">
          <div className="border-b border-line-subtle pb-4">
            <h2 id="status-timeline-heading" className="scroll-mt-24 text-lg font-semibold text-ink">Application history</h2>
            <p className="mt-1 text-sm leading-6 text-muted">Submission, evaluation, and recorded decisions, from earliest to latest.</p>
          </div>
          <ApplicationTimeline currentStatus={application.status} events={events} />
        </section>
      </div>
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
              Other positions in this posting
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

    </div>
  );
}
