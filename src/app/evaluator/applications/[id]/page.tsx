import { createPageMetadata } from "@/lib/metadata";
import { notFound, redirect } from "next/navigation";
import {
  ApplicationCriteriaPoints,
  ApplicationProvisionalTotal,
} from "@/components/application/ApplicationCriteriaPoints";
import type { ApplicationCriterionPointsRow } from "@/types/application-criterion-points";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getEvaluatorContext } from "@/lib/auth/server";
import { buildApplicationCriterionPoints } from "@/utils/build-application-criterion-points";
import { formatPositionLabel } from "@/utils/format-position-track";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { getNonHrApplicationStatusForDisplay } from "@/utils/non-hr-application-status";
import { areRequiredDocumentsVerified } from "@/utils/required-document-review";
import { ApplicationEvaluationPanel } from "../components/ApplicationEvaluationPanel";
import { ApplicationCriterionScoresForm } from "../components/ApplicationCriterionScoresForm";

export const metadata = createPageMetadata(
  "Application evaluation",
  "Review applicant qualifications and record evaluation ratings.",
);

export default async function EvaluatorApplicationReviewPage({
  params,
}: Readonly<{
  params: Promise<{ id: string }>;
}>) {
  const { id } = await params;
  const evaluator = await getEvaluatorContext();
  if (!evaluator) redirect("/");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: application, error } = await evaluator.supabase
    .from("v_anonymized_applicants")
    .select(
      "application_id, applicant_number, application_status, job_id, training_hours, position_title, position_track",
    )
    .eq("application_id", id)
    .maybeSingle();

  if (error) {
    return (
      <EmptyState
        description="Refresh the page to try loading applicant scoring information again."
        title="Rating unavailable"
      />
    );
  }
  if (!application) notFound();

  const { data: applicationDetails } = await evaluator.supabase
    .from("applications")
    .select("position_id")
    .eq("id", id)
    .maybeSingle();

  const [
    jobResult,
    jobPositionsResult,
    requiredTypesResult,
    documentsResult,
    scoringResult,
    evaluationResult,
    criterionScoresResult,
  ] = await Promise.all([
    evaluator.supabase
      .from("job_postings")
      .select("title, evaluation_scheduled_at")
      .eq("id", application.job_id)
      .maybeSingle(),
    evaluator.supabase
      .from("job_posting_positions")
      .select("position_id, weight_profile_id, minimum_total_points")
      .eq("job_id", application.job_id),
    evaluator.supabase
      .from("document_types")
      .select("name")
      .eq("is_required", true),
    evaluator.supabase
      .from("v_anonymized_documents")
      .select("document_id, document_type, document_status, uploaded_at")
      .eq("application_id", id)
      .order("uploaded_at", { ascending: false }),
    evaluator.supabase
      .from("v_application_scoring")
      .select("criterion_key, applicant_level, minimum_level, maximum_points, points, matched_threshold")
      .eq("application_id", id),
    evaluator.supabase
      .from("application_evaluations")
      .select("result, remarks, evaluated_at")
      .eq("application_id", id)
      .order("evaluated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    evaluator.supabase
      .from("application_criterion_scores")
      .select(
        "criterion_id, points, criterion:position_criteria(criterion_key, title)",
      )
      .eq("application_id", id),
  ]);
  const evaluationScheduledAt = jobResult.data?.evaluation_scheduled_at ?? null;

  const linkedPositionIds = (jobPositionsResult.data ?? []).map(
    (jobPosition) => jobPosition.position_id,
  );
  const resolvedPositionId =
    applicationDetails?.position_id ??
    (linkedPositionIds.length === 1 ? linkedPositionIds[0] : null);
  const jobPosition = (jobPositionsResult.data ?? []).find(
    (item) => item.position_id === resolvedPositionId,
  );
  const criterionWeightsResult = jobPosition
    ? await evaluator.supabase
        .from("position_criterion_weights")
        .select("criterion_id, points")
        .eq("profile_id", jobPosition.weight_profile_id)
    : { data: [], error: null };
  const criterionIds = (criterionWeightsResult.data ?? []).map(
    (weight) => weight.criterion_id,
  );
  const criteriaResult = criterionIds.length
    ? await evaluator.supabase
        .from("position_criteria")
        .select("id, criterion_key, title, display_order")
        .in("id", criterionIds)
        .order("display_order")
    : { data: [], error: null };

  const requiredDocumentsVerified =
    !requiredTypesResult.error &&
    !documentsResult.error &&
    areRequiredDocumentsVerified(
      requiredTypesResult.data ?? [],
      documentsResult.data ?? [],
    );
  const documentReviewUnavailable = Boolean(
    requiredTypesResult.error || documentsResult.error,
  );
  const automaticScoresPending =
    !requiredDocumentsVerified && !documentReviewUnavailable;
  const scoreableStatus = [
    "SUBMITTED",
    "UNDER_EVALUATION",
    "ASSESSMENT_SCORED",
  ].includes(application.application_status);
  const readyForEvaluation = ["ASSESSMENT_SCORED", "QUALIFIED"].includes(
    application.application_status,
  );
  const scoresAreFinal = [
    "ASSESSMENT_SCORED",
    "QUALIFIED",
    "NOT_QUALIFIED",
    "HIRED",
    "NOT_SELECTED",
    "REJECTED",
  ].includes(application.application_status);
  const evaluationIsFinal = ["HIRED", "NOT_SELECTED", "REJECTED"].includes(
    application.application_status,
  );
  const showPreviousEvaluationResult = Boolean(
    evaluationResult.data &&
      evaluationResult.data.result !== application.application_status,
  );
  const automaticScores = scoringResult.data ?? [];
  const educationPointsResult = automaticScores.find((row) => row.criterion_key === "EDUCATION");
  const trainingPointsResult = automaticScores.find((row) => row.criterion_key === "TRAINING");
  const experiencePointsResult = automaticScores.find((row) => row.criterion_key === "EXPERIENCE");
  const experiencePointsUnavailable = Boolean(
    scoringResult.error || documentReviewUnavailable,
  );
  const experiencePoints = experiencePointsResult?.points ?? null;

  const criteriaUnavailable = Boolean(
    jobPositionsResult.error ||
      !jobPosition ||
      criterionWeightsResult.error ||
      criteriaResult.error,
  );
  const criteriaUnavailableMessage =
    jobPositionsResult.error ||
    criterionWeightsResult.error ||
    criteriaResult.error
      ? "Criteria points are unavailable right now. Refresh the page to try again."
      : "Criteria points are unavailable because this application has no linked position scoring profile.";
  const criterionRows: ApplicationCriterionPointsRow[] =
    buildApplicationCriterionPoints({
      criteria: criteriaResult.data ?? [],
      weights: criterionWeightsResult.data ?? [],
      scores: criterionScoresResult.data ?? [],
      educationPoints: educationPointsResult ? { education_points: educationPointsResult.points } : null,
      educationUnavailable: Boolean(scoringResult.error || documentReviewUnavailable),
      trainingPoints: trainingPointsResult ? { training_hours: application.training_hours, training_points: trainingPointsResult.points } : null,
      trainingUnavailable: Boolean(scoringResult.error || documentReviewUnavailable),
      experiencePoints: {
        points: experiencePoints,
      },
      experienceUnavailable: experiencePointsUnavailable,
      scoresUnavailable: Boolean(criterionScoresResult.error),
      automaticScoresPending,
      pendingAutomaticScoresDetail:
        "Education, training, and experience points appear after central online review is complete.",
    });
  const automaticCriterionKeys = new Set(["EDUCATION", "TRAINING", "EXPERIENCE"]);
  const manualCriteria = (criteriaResult.data ?? [])
    .filter((criterion) => !automaticCriterionKeys.has(criterion.criterion_key))
    .map((criterion) => ({
      id: criterion.id,
      criterionKey: criterion.criterion_key,
      title: criterion.title,
      maxPoints: Number(criterionWeightsResult.data?.find((weight) => weight.criterion_id === criterion.id)?.points ?? 0),
    }));
  const existingScores = Object.fromEntries(
    (criterionScoresResult.data ?? []).map((score) => [score.criterion_id, Number(score.points)]),
  );
  const assessmentScoresReady =
    !criterionScoresResult.error &&
    manualCriteria.length > 0 && manualCriteria.every((criterion) => existingScores[criterion.id] != null);

  return (
    <>
      <PageHeader
        description={`${jobResult.data?.title ?? "Application review"} · ${
          application.position_title
            ? formatPositionLabel(
                application.position_title,
                application.position_track ?? "",
              )
            : "Position not recorded"
        }`}
        eyebrow="Applicant rating"
        title={application.applicant_number}
        backHref="/evaluator/evaluation-schedules"
        backLabel="Assigned applicants"
      />
      <section
        aria-label="Application status"
        className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-primary/30 bg-primary-light p-4 sm:p-5"
      >
        <div>
          <p className="text-xs font-semibold text-primary">
            Application status
          </p>
        </div>
        <WorkflowStatusTag status={getNonHrApplicationStatusForDisplay(application.application_status)} />
      </section>
      <section
        aria-live="polite"
        className={`mt-5 rounded-lg border p-4 ${
          evaluationScheduledAt
            ? "border-primary/20 bg-primary-light/40"
            : "border-line bg-panel-muted"
        }`}
        role="status"
      >
        <p className="text-sm font-semibold text-ink">
          {jobResult.error
            ? "Job evaluation schedule unavailable"
            : evaluationScheduledAt
              ? "Evaluation scheduled by HR for this job"
              : "Read-only until HR schedules this job posting"}
        </p>
        {jobResult.error ? (
          <p className="mt-1 text-sm text-muted">
            Rating actions remain locked until this posting schedule can be confirmed. Refresh to try again.
          </p>
        ) : evaluationScheduledAt ? (
          <p className="mt-1 text-sm text-muted">
            {formatPhilippineDateTime(evaluationScheduledAt)} · applies to all schools evaluating this job
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            Rating fields will unlock after HR schedules this job posting. School ratings and central online document review can proceed in parallel.
          </p>
        )}
      </section>
      {evaluationScheduledAt && scoreableStatus && !requiredDocumentsVerified && (
        <section
          aria-live="polite"
          className="mt-5 rounded-lg border border-warning/30 bg-warning/10 p-4"
          role="status"
        >
          <p className="text-sm font-semibold text-warning">
            {documentReviewUnavailable
              ? "Document review status is unavailable"
              : "Central online document review is pending"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {documentReviewUnavailable
              ? "You can continue entering assessment scores. Refresh to check the central review status; document-based points and the final decision remain locked until it is available."
              : "You can enter assessment scores while central review proceeds. Education, training, and experience points and the final decision wait until all required online documents are verified."}
          </p>
        </section>
      )}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(16rem,0.8fr)]">
        <section className="rounded-lg border border-line bg-panel p-5 sm:p-6">
          <ApplicationCriteriaPoints
            description="Current applicant points out of the maximum for each criterion."
            rows={criterionRows}
            unavailable={criteriaUnavailable}
            unavailableMessage={criteriaUnavailableMessage}
          />
        </section>
        <div className="rounded-lg border border-line bg-panel">
          <ApplicationProvisionalTotal
            note={requiredDocumentsVerified
              ? "This total includes points currently available; unscored or unavailable criteria are excluded."
              : "This is provisional. Education, training, and experience points will appear after central online review."}
            rows={criterionRows}
            title="Current total"
            unavailable={criteriaUnavailable}
          />
        </div>
      </div>
      {evaluationScheduledAt && scoreableStatus && (
        <div className="mt-5">
          <ApplicationCriterionScoresForm
            applicationId={id}
            isFinal={scoresAreFinal}
            returnHref={`/evaluator/applications/${id}`}
            criteria={manualCriteria}
            existingScores={existingScores}
            scoresUnavailable={criteriaUnavailable || Boolean(criterionScoresResult.error)}
          />
        </div>
      )}
      {application.application_status === "NOT_QUALIFIED" && jobPosition?.minimum_total_points != null && (
        <p className="mt-5 rounded-sm border border-danger/30 bg-danger/5 p-4 text-sm text-danger" role="status">
          This application was automatically disqualified after all criteria were scored because the total is below the {jobPosition.minimum_total_points} point minimum.
        </p>
      )}
      {evaluationScheduledAt &&
        (readyForEvaluation &&
        assessmentScoresReady &&
        requiredDocumentsVerified ? (
          <div className="mt-5">
            <ApplicationEvaluationPanel
              applicationId={id}
              isFinal={evaluationIsFinal}
              showPreviousEvaluationResult={showPreviousEvaluationResult}
              previousEvaluation={evaluationResult.data ?? null}
            />
          </div>
        ) : (
          <p className="mt-5 rounded-lg border border-line bg-panel-muted p-4 text-sm text-muted">
            {requiredDocumentsVerified
              ? "The evaluator decision will appear after every configured criterion has points."
              : documentReviewUnavailable
                ? "The evaluator decision stays locked until the central document review status is available."
                : "The evaluator decision stays locked until the central reviewer verifies all required online documents."}
          </p>
        ))}
    </>
  );
}
