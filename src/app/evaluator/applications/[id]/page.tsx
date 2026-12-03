import { notFound, redirect } from "next/navigation";
import {
  ApplicationCriteriaPoints,
  ApplicationProvisionalTotal,
} from "@/components/application/ApplicationCriteriaPoints";
import type { ApplicationCriterionPointsRow } from "@/types/application-criterion-points";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { canReplaceVerifiedDocumentType } from "@/constants/documents";
import { getEvaluatorContext } from "@/lib/auth/server";
import {
  calculatePublicTeachingExperience,
  formatExperienceMonths,
} from "@/utils/calculate-public-teaching-experience";
import { buildApplicationCriterionPoints } from "@/utils/build-application-criterion-points";
import { formatPositionLabel } from "@/utils/format-position-track";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { ApplicationEvaluationPanel } from "../components/ApplicationEvaluationPanel";
import { ApplicationCriterionScoresForm } from "../components/ApplicationCriterionScoresForm";
import { AnonymizedApplicantReview } from "./components/AnonymizedApplicantReview";
import { SchoolDocumentAuthenticity } from "./components/SchoolDocumentAuthenticity";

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
      "application_id, applicant_number, application_status, job_id, experience_years, training_hours, skills, position_title, position_track",
    )
    .eq("application_id", id)
    .maybeSingle();

  if (error) {
    return (
      <EmptyState
        description="Refresh the page to try loading anonymized applicant information again."
        title="Applicant review unavailable"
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
    authenticityResult,
    educationResult,
    scoringResult,
    experienceResult,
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
      .from("application_document_authenticity_reviews")
      .select("document_id, finding, remarks, reviewed_at")
      .eq("application_id", id),
    evaluator.supabase
      .from("v_anonymized_education")
      .select(
        "education_id, level, school_name, degree_course, period_from, period_to, highest_level_units_earned, graduate_degree_type, graduate_degree_completed, graduate_units_earned, year_graduated, honors_received, college_degree_completed",
      )
      .eq("application_id", id)
      .order("sort_order"),
    evaluator.supabase
      .from("v_application_scoring")
      .select("criterion_key, applicant_level, minimum_level, maximum_points, points, matched_threshold")
      .eq("application_id", id),
    evaluator.supabase
      .from("v_anonymized_work_experience")
      .select(
        "experience_id, date_from, date_to, position_title, agency_company, appointment_status, is_gov_service, duties_description",
      )
      .eq("application_id", id)
      .order("sort_order"),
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

  const latestDocumentStatusByType = new Map<string, string>();
  const verifiedEducationTypes = new Set<string>();
  for (const document of documentsResult.data ?? []) {
    if (!latestDocumentStatusByType.has(document.document_type)) {
      latestDocumentStatusByType.set(
        document.document_type,
        document.document_status,
      );
    }
    if (
      document.document_status === "VERIFIED" &&
      canReplaceVerifiedDocumentType(document.document_type)
    ) {
      verifiedEducationTypes.add(document.document_type);
    }
  }
  const requiredDocumentsVerified =
    !requiredTypesResult.error &&
    !documentsResult.error &&
    (requiredTypesResult.data ?? []).every(
      (documentType) =>
        canReplaceVerifiedDocumentType(documentType.name)
          ? verifiedEducationTypes.has(documentType.name)
          : latestDocumentStatusByType.get(documentType.name) === "VERIFIED",
    );
  const readyForEvaluation = ["ASSESSMENT_SCORED", "QUALIFIED"].includes(
    application.application_status,
  );
  const publicTeachingExperience = calculatePublicTeachingExperience(
    experienceResult.data ?? [],
  );
  const automaticScores = scoringResult.data ?? [];
  const educationPointsResult = automaticScores.find((row) => row.criterion_key === "EDUCATION");
  const trainingPointsResult = automaticScores.find((row) => row.criterion_key === "TRAINING");
  const experiencePointsResult = automaticScores.find((row) => row.criterion_key === "EXPERIENCE");
  const experiencePointsUnavailable = Boolean(experienceResult.error || scoringResult.error);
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
      educationUnavailable: Boolean(educationResult.error || scoringResult.error),
      trainingPoints: trainingPointsResult ? { training_hours: application.training_hours, training_points: trainingPointsResult.points } : null,
      trainingUnavailable: Boolean(scoringResult.error),
      experiencePoints: {
        points: experiencePoints,
      },
      experienceUnavailable: experiencePointsUnavailable,
      scoresUnavailable: Boolean(criterionScoresResult.error),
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
        eyebrow="Anonymized applicant review"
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
        <WorkflowStatusTag status={application.application_status} />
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
            You can review applicant details, but evaluation actions remain locked until this posting schedule can be confirmed. Refresh to try again.
          </p>
        ) : evaluationScheduledAt ? (
          <p className="mt-1 text-sm text-muted">
            {formatPhilippineDateTime(evaluationScheduledAt)} · applies to all schools evaluating this job
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">
            You can review applicant details now. Criterion scoring and document findings will unlock after HR schedules this job posting.
          </p>
        )}
      </section>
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
            note="This total includes points currently available; unscored or unavailable criteria are excluded."
            rows={criterionRows}
            title="Current total"
            unavailable={criteriaUnavailable}
          />
        </div>
      </div>
      <AnonymizedApplicantReview
        applicationId={id}
        applicantNumber={application.applicant_number}
        documentsUnavailable={Boolean(documentsResult.error)}
        documents={documentsResult.data ?? []}
        educationUnavailable={Boolean(educationResult.error)}
        education={educationResult.data ?? []}
        experienceIncrementLevel={publicTeachingExperience.incrementLevel}
        qualifyingExperienceLabel={formatExperienceMonths(
          publicTeachingExperience.qualifyingMonths,
        )}
        experienceYears={application.experience_years}
        workExperienceUnavailable={Boolean(experienceResult.error)}
        workExperience={experienceResult.data ?? []}
        skills={application.skills}
      />
      {evaluationScheduledAt && (
        <SchoolDocumentAuthenticity
          applicationId={id}
          documents={documentsResult.data ?? []}
          findings={authenticityResult.data ?? []}
          unavailable={Boolean(documentsResult.error || authenticityResult.error)}
        />
      )}
      {evaluationScheduledAt && requiredDocumentsVerified &&
      ["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED"].includes(application.application_status) && (
        <div className="mt-5">
          <ApplicationCriterionScoresForm
            applicationId={id}
            applicationStatus={application.application_status}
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
        (readyForEvaluation && assessmentScoresReady ? (
          <div className="mt-5">
            <ApplicationEvaluationPanel
              applicationId={id}
              applicationStatus={application.application_status}
              previousEvaluation={evaluationResult.data ?? null}
            />
          </div>
        ) : (
          <p className="mt-5 rounded-lg border border-line bg-panel-muted p-4 text-sm text-muted">
            The evaluator decision will appear after every configured criterion has points and all required documents are verified.
          </p>
        ))}
    </>
  );
}
