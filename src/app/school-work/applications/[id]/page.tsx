import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { DocumentTextIcon } from "@heroicons/react/24/outline";
import { SCHOOL_ROLE_LABELS, type SchoolRole } from "@/constants/school-roles";
import { getSchoolWorkspaceContext } from "@/lib/auth/server";
import { averageScore } from "@/utils/scoring";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { getNonHrApplicationStatusForDisplay } from "@/utils/non-hr-application-status";
import {
  getEffectiveRequiredDocuments,
  areRequiredDocumentsVerified,
  areRequiredPhysicalDocumentsLegitimate,
} from "@/utils/required-document-review";
import {
  CriterionScoreForm,
  SchoolDocumentReviewButton,
  SchoolHeadDecisionForm,
} from "../ReviewForms";
import dayjs from "dayjs";

const FINAL_STATUSES = new Set([
  "QUALIFIED",
  "NOT_QUALIFIED",
  "HIRED",
  "NOT_SELECTED",
  "REJECTED",
]);

function roleForCriterion(criterionKey: string): SchoolRole | null {
  if (criterionKey === "CLASSROOM_OBSERVATION") return "DEMO_TEACHING_SCORER";
  if (criterionKey === "TEACHER_REFLECTION") return "NCOI_SCORER";
  if (["EDUCATION", "TRAINING", "EXPERIENCE"].includes(criterionKey))
    return null;
  return "ASSESSMENT_SCORER";
}

function formatFinding(finding: string) {
  return finding
    .replaceAll("_", " ")
    .toLocaleLowerCase()
    .replace(/^\w/, (letter) => letter.toLocaleUpperCase());
}

async function getRequestTimestamp() {
  await connection();
  return Date.now();
}

export const metadata = createPageMetadata(
  "School application review",
  "Review applicant qualifications, documents, and evaluation criteria.",
);

export default async function SchoolApplicationReviewPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const workspace = await getSchoolWorkspaceContext();
  if (!workspace) redirect("/");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [applicationResult, anonymousResult] = await Promise.all([
    workspace.supabase
      .from("applications")
      .select("id, job_id, position_id, school_id, status, applied_at")
      .eq("id", id)
      .maybeSingle(),
    workspace.supabase
      .from("v_anonymized_applicants")
      .select(
        "application_id, applicant_number, application_status, applied_at, job_id, position_title, position_track",
      )
      .eq("application_id", id)
      .maybeSingle(),
  ]);
  const application = applicationResult.data;
  const anonymousApplication = anonymousResult.data;
  if (
    applicationResult.error ||
    !application ||
    anonymousResult.error ||
    !anonymousApplication
  )
    notFound();

  const [
    job,
    position,
    requiredTypesResult,
    documentsResult,
    roleAssignmentsResult,
    findingsResult,
    initialScoreSummaryResult,
    ratersResult,
    myScoresResult,
  ] = await Promise.all([
    workspace.supabase
      .from("job_postings")
      .select("title, evaluation_scheduled_at")
      .eq("id", application.job_id)
      .maybeSingle(),
    application.position_id
      ? workspace.supabase
          .from("positions")
          .select("title")
          .eq("id", application.position_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    workspace.supabase
      .from("document_types")
      .select("name")
      .eq("is_required", true),
    workspace.supabase
      .from("v_anonymized_documents")
      .select(
        "document_id, document_type, document_status, storage_key, uploaded_at",
      )
      .eq("application_id", id)
      .order("uploaded_at", { ascending: false }),
    workspace.supabase
      .from("v_school_application_role_assignments")
      .select(
        "application_id, school_role, assignee_profile_id, display_name_snapshot, assigned_at, submitted_at",
      )
      .eq("application_id", id),
    workspace.supabase
      .from("v_school_application_document_findings")
      .select(
        "application_id, document_id, finding, remarks, reviewed_at, reviewer_name",
      )
      .eq("application_id", id),
    workspace.supabase
      .from("v_school_application_score_summary")
      .select(
        "application_id, criterion_id, criterion_key, criterion_title, maximum_points, points, is_complete, total_points, minimum_total_points, meets_minimum_score",
      )
      .eq("application_id", id),
    workspace.supabase
      .from("v_application_criterion_raters")
      .select(
        "application_id, criterion_id, criterion_key, school_role, scorer_name, points, submitted_at",
      )
      .eq("application_id", id),
    workspace.supabase
      .from("application_criterion_scores")
      .select("criterion_id, points")
      .eq("application_id", id)
      .eq("evaluator_id", workspace.user.id),
  ]);
  let scoreSummaryResult = initialScoreSummaryResult;
  if (
    initialScoreSummaryResult.error?.code === "42703" &&
    initialScoreSummaryResult.error.message.includes("meets_minimum_score")
  ) {
    const legacySummaryResult = await workspace.supabase
      .from("v_school_application_score_summary")
      .select(
        "application_id, criterion_id, criterion_key, criterion_title, maximum_points, points, is_complete, total_points, minimum_total_points",
      )
      .eq("application_id", id);
    scoreSummaryResult = {
      ...legacySummaryResult,
      data:
        legacySummaryResult.data?.map((row) => ({
          ...row,
          total_points: row.is_complete ? row.total_points : null,
          meets_minimum_score:
            workspace.isHead && row.is_complete
              ? row.minimum_total_points === null ||
                (row.total_points !== null &&
                  row.total_points >= row.minimum_total_points)
              : null,
        })) ?? null,
    } as typeof initialScoreSummaryResult;
  }
  const summaryRows = scoreSummaryResult.data ?? [];
  const roleAssignments = roleAssignmentsResult.data ?? [];
  const raters = ratersResult.data ?? [];
  const currentUserAssignments = roleAssignments.filter(
    (assignment) => assignment.assignee_profile_id === workspace.user.id,
  );
  const assignedSchoolRoles = new Set(
    currentUserAssignments.map((assignment) => assignment.school_role),
  );
  const hasScoringAssignments = [...assignedSchoolRoles].some(
    (role) => role !== "DOCUMENT_REVIEWER",
  );
  if (
    roleAssignmentsResult.error ||
    ((workspace.isHead || hasScoringAssignments) &&
      (scoreSummaryResult.error || ratersResult.error))
  ) {
    return (
      <EmptyState
        title="Review details unavailable"
        description="Refresh the application to load the review information available to your school role."
      />
    );
  }

  const visibleSummaryRows = workspace.isHead
    ? summaryRows
    : summaryRows.filter((criterion) => {
        const schoolRole = roleForCriterion(criterion.criterion_key);
        return schoolRole !== null && assignedSchoolRoles.has(schoolRole);
      });
  const myScores = new Map(
    (myScoresResult.data ?? []).map((score) => [
      score.criterion_id,
      score.points,
    ]),
  );
  const ratersByCriterion = new Map<string, typeof raters>();
  for (const rater of raters) {
    const current = ratersByCriterion.get(rater.criterion_id) ?? [];
    current.push(rater);
    ratersByCriterion.set(rater.criterion_id, current);
  }
  const assignmentsByRole = new Map<string, typeof roleAssignments>();
  for (const assignment of roleAssignments) {
    const current = assignmentsByRole.get(assignment.school_role) ?? [];
    current.push(assignment);
    assignmentsByRole.set(assignment.school_role, current);
  }
  const documentReviewerAssignment =
    (assignmentsByRole.get("DOCUMENT_REVIEWER") ?? [])[0] ?? null;
  const currentFindings = new Map(
    (findingsResult.data ?? []).map((finding) => [
      finding.document_id,
      finding,
    ]),
  );
  const documentReviewUnavailable = Boolean(
    requiredTypesResult.error || documentsResult.error,
  );
  const physicalReviewUnavailable = Boolean(
    requiredTypesResult.error || documentsResult.error || findingsResult.error,
  );
  const requiredDocumentsVerified =
    !documentReviewUnavailable &&
    areRequiredDocumentsVerified(
      requiredTypesResult.data ?? [],
      documentsResult.data ?? [],
    );
  const requiredPhysicalDocumentsLegitimate =
    !physicalReviewUnavailable &&
    areRequiredPhysicalDocumentsLegitimate(
      requiredTypesResult.data ?? [],
      documentsResult.data ?? [],
      findingsResult.data ?? [],
    );
  const effectiveRequiredDocuments = getEffectiveRequiredDocuments(
    requiredTypesResult.data ?? [],
    documentsResult.data ?? [],
  );
  const legitimateCount = effectiveRequiredDocuments.filter(
    (document) =>
      document &&
      currentFindings.get(document.document_id)?.finding === "LEGITIMATE",
  ).length;
  const evaluationStartsAt = job.data?.evaluation_scheduled_at;
  // Request-time schedule gate; database checks again when saving.

  const evaluationStarted = Boolean(
    evaluationStartsAt && Date.parse(evaluationStartsAt) <= await getRequestTimestamp(),
  );
  const evaluationUnavailableReason =
    job.error || !job.data
      ? "The evaluation schedule could not be loaded. Refresh the application and try again."
      : evaluationStarted
        ? undefined
        : evaluationStartsAt
          ? `School review opens ${dayjs(evaluationStartsAt).format("MMMM DD, YYYY")}. Contact HR if the evaluation schedule needs to change.`
          : "HR must set an evaluation start date before school reviews can begin.";
  const physicalReviewProgress = documentsResult.error
    ? documentReviewerAssignment?.submitted_at
      ? "review submitted"
      : "review in progress"
    : `${legitimateCount} of ${effectiveRequiredDocuments.length} required originals verified${documentReviewerAssignment?.submitted_at ? " · review submitted" : ""}`;
  const scoreComplete =
    summaryRows.length > 0 && summaryRows.every((row) => row.is_complete);
  const canViewApplicantScores =
    workspace.isHead && currentUserAssignments.length === 0;
  const maximumTotal = summaryRows.reduce(
    (total, row) => total + row.maximum_points,
    0,
  );
  const totalPoints = summaryRows[0]?.total_points ?? null;
  const minimumTotal = summaryRows[0]?.minimum_total_points ?? null;
  const meetsMinimumScore = canViewApplicantScores
    ? minimumTotal === null ||
      (totalPoints !== null && totalPoints >= minimumTotal)
    : summaryRows[0]?.meets_minimum_score === true;
  const acceptsSchoolReviews = [
    "SUBMITTED",
    "UNDER_EVALUATION",
    "ASSESSMENT_SCORED",
  ].includes(application.status);
  const reviewUnavailableReason = acceptsSchoolReviews
    ? evaluationUnavailableReason
    : "This application is closed for school review.";
  const canReviewPhysicalDocuments =
    workspace.isHead ||
    currentUserAssignments.some(
      (assignment) => assignment.school_role === "DOCUMENT_REVIEWER",
    );
  const isFinal = FINAL_STATUSES.has(application.status);
  const canQualify =
    requiredDocumentsVerified &&
    requiredPhysicalDocumentsLegitimate &&
    meetsMinimumScore;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={workspace.schoolName}
        title={job?.data?.title ?? "Application review"}
        description="School ratings, physical original checks, and central online review can proceed in parallel. Document-based points and qualification wait for the required reviews."
        backHref="/school-work"
        backLabel="School workload"
        actions={
          <WorkflowStatusTag
            status={workspace.isHead ? application.status : getNonHrApplicationStatusForDisplay(application.status)}
          />
        }
      />

      <section
        className="grid gap-4 rounded-md border border-line bg-panel p-5 sm:grid-cols-3"
        aria-label="Application summary"
      >
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Applicant
          </p>
          <p className="mt-1 font-semibold text-ink">
            {anonymousApplication.applicant_number}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Position
          </p>
          <p className="mt-1 font-semibold text-ink">
            {position?.data?.title ??
              anonymousApplication.position_title ??
              "Position unavailable"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Applied
          </p>
          <p className="mt-1 font-semibold text-ink">
            {formatPhilippineDateTime(application.applied_at)}
          </p>
        </div>
      </section>

      {evaluationUnavailableReason && (
        <p
          role="status"
          className="rounded-md border border-line bg-panel-muted p-4 text-sm text-ink"
        >
          {evaluationUnavailableReason}
        </p>
      )}
      {workspace.isHead && (
        <section
          className="rounded-md border border-line bg-panel p-5"
          aria-labelledby="school-decision-heading"
        >
          <h2
            id="school-decision-heading"
            className="text-lg font-semibold text-ink"
          >
            School Head decision
          </h2>
          <ul className="mt-3 space-y-1 text-sm text-muted">
            <li>
              Scoring:{" "}
              {scoreComplete
                ? "Complete"
                : "Pending scores or document-based points"}
            </li>
            <li>
              Central required documents:{" "}
              {requiredDocumentsVerified ? "Verified" : "Pending verification"}
            </li>
            <li>
              Required physical originals:{" "}
              {requiredPhysicalDocumentsLegitimate
                ? "Legitimate"
                : "Pending verification"}
            </li>
            <li>
              Minimum score:{" "}
              {!scoreComplete
                ? "Awaiting completed scores"
                : meetsMinimumScore
                  ? "Met or no cutoff configured"
                  : "Not met"}
            </li>
          </ul>
          {evaluationStarted &&
          scoreComplete &&
          application.status === "ASSESSMENT_SCORED" ? (
            <SchoolHeadDecisionForm
              key={String(canQualify)}
              applicationId={id}
              canQualify={canQualify}
            />
          ) : (
            <p className="mt-3 text-sm text-muted">
              {isFinal
                ? "A decision has already been recorded for this application."
                : "The decision form becomes available when the evaluation has started and all configured scores are complete."}
            </p>
          )}
        </section>
      )}
      {canViewApplicantScores && (
        <section
          className="rounded-md border border-line bg-panel p-5"
          aria-labelledby="school-score-summary-heading"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2
                className="text-lg font-semibold text-ink"
                id="school-score-summary-heading"
              >
                Scoring progress
              </h2>
              <p className="mt-1 text-sm text-muted">
                School ratings can proceed while central review is underway.
                Final qualification waits for the required online and physical
                document checks.
              </p>
            </div>
            <p className="text-right text-sm text-muted">
              <strong className="text-2xl text-primary">
                {totalPoints === null ? "Pending" : totalPoints.toFixed(2)}
              </strong>
              <span> / {maximumTotal.toFixed(2)} points</span>
              <span className="block text-xs">
                {scoreComplete
                  ? "All available criteria are complete"
                  : "Some ratings or document-based points are pending"}
              </span>
            </p>
          </div>
          {minimumTotal !== null && (
            <p className="mt-3 text-sm text-muted">
              Minimum total for this position: {minimumTotal.toFixed(2)} points.
            </p>
          )}
          {scoreComplete &&
            minimumTotal !== null &&
            totalPoints !== null &&
            totalPoints < minimumTotal && (
              <p className="mt-2 text-sm font-medium text-warning">
                The total is below the position minimum. The applicant cannot be
                marked Qualified.
              </p>
            )}
        </section>
      )}

      {(workspace.isHead || visibleSummaryRows.length > 0) && (
        <section
          className="rounded-md border border-line bg-panel"
          aria-labelledby="criteria-heading"
        >
          <div className="border-b border-line-subtle p-5">
            <h2
              className="text-lg font-semibold text-ink"
              id="criteria-heading"
            >
              Criterion ratings
            </h2>
            <p className="mt-1 text-sm text-muted">
              Each rating is attributed to the assigned school staff member.
              Demo Teaching Scorers enter their ratings after the applicant’s
              demonstration; their scores are averaged after everyone assigned
              submits.
            </p>
          </div>
          {visibleSummaryRows.length ? (
            <ol className="divide-y divide-line-subtle">
              {visibleSummaryRows.map((criterion) => {
                const schoolRole = roleForCriterion(criterion.criterion_key);
                const criterionRaters =
                  ratersByCriterion.get(criterion.criterion_id) ?? [];
                const roleAssignmentsForCriterion = schoolRole
                  ? (assignmentsByRole.get(schoolRole) ?? [])
                  : [];
                const demoRaters = roleAssignmentsForCriterion.length
                  ? criterionRaters.filter(
                      (rater) => rater.school_role === "DEMO_TEACHING_SCORER",
                    )
                  : criterionRaters;
                const isMyCriterion =
                  schoolRole !== null &&
                  currentUserAssignments.some(
                    (assignment) => assignment.school_role === schoolRole,
                  );
                const demoComplete =
                  schoolRole !== "DEMO_TEACHING_SCORER" ||
                  (roleAssignmentsForCriterion.length > 0
                    ? demoRaters.length ===
                        roleAssignmentsForCriterion.length &&
                      demoRaters.every((rater) => rater.points !== null)
                    : isFinal &&
                      demoRaters.length > 0 &&
                      demoRaters.every((rater) => rater.points !== null));
                const demoAverage = demoComplete
                  ? averageScore(demoRaters.map((rater) => rater.points ?? 0))
                  : null;
                const earnedPoints = canViewApplicantScores
                  ? criterion.criterion_key === "CLASSROOM_OBSERVATION"
                    ? demoAverage
                    : criterion.points
                  : null;
                const currentPoints =
                  myScores.get(criterion.criterion_id) ?? null;

                return (
                  <li className="p-5" key={criterion.criterion_id}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold text-ink">
                          {criterion.criterion_title}
                        </h3>
                        {schoolRole ? (
                          <p className="mt-1 text-xs text-muted">
                            Rated by {SCHOOL_ROLE_LABELS[schoolRole]}
                            {schoolRole === "DEMO_TEACHING_SCORER"
                              ? " · the final criterion score is their average"
                              : ""}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-muted">
                            {requiredDocumentsVerified
                              ? "Calculated from submitted PDS records."
                              : "Document-based points appear after central online verification."}
                          </p>
                        )}
                      </div>
                      <p className="shrink-0 text-sm text-muted">
                        {canViewApplicantScores ? (
                          earnedPoints !== null ? (
                            <>
                              <strong className="text-ink">
                                {earnedPoints.toFixed(2)}
                              </strong>{" "}
                              / {criterion.maximum_points.toFixed(2)} points
                            </>
                          ) : (
                            `Not scored / ${criterion.maximum_points.toFixed(2)} points`
                          )
                        ) : (
                          `Maximum ${criterion.maximum_points.toFixed(2)} points`
                        )}
                      </p>
                    </div>
                    {schoolRole && (
                      <div className="mt-4 rounded-sm bg-primary-light dark:bg-panel p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                          Assigned raters
                        </p>
                        {criterionRaters.length ? (
                          <ul className="mt-2 divide-y divide-line-subtle">
                            {criterionRaters.map((rater) => {
                              const raterStatus = rater.submitted_at
                                ? schoolRole === "DEMO_TEACHING_SCORER"
                                  ? "Rating submitted"
                                  : "Score submitted"
                                : schoolRole === "DEMO_TEACHING_SCORER"
                                  ? "Awaiting rating"
                                  : "Awaiting score";
                              return (
                                <li
                                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                                  key={`${rater.school_role}-${rater.scorer_name}`}
                                >
                                  <span className="font-medium text-ink">
                                    {rater.scorer_name}
                                  </span>
                                  <span className="text-muted">
                                    {raterStatus}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="mt-2 text-sm text-muted">
                            No scorer is assigned yet. A School Head can add
                            staff to this role from the school team page.
                          </p>
                        )}
                      </div>
                    )}
                    {schoolRole && !roleAssignmentsForCriterion.length && (
                      <p className="mt-3 text-sm text-warning">
                        This criterion is not assigned. Add a staff member to{" "}
                        {SCHOOL_ROLE_LABELS[schoolRole]} to start scoring.
                      </p>
                    )}
                    {isMyCriterion && (
                      <CriterionScoreForm
                        applicationId={id}
                        criterionId={criterion.criterion_id}
                        criterionTitle={criterion.criterion_title}
                        maximumPoints={criterion.maximum_points}
                        existingPoints={currentPoints}
                        disabledReason={reviewUnavailableReason}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : workspace.isHead ? (
            <div className="p-5">
              <EmptyState
                compact
                title="No scoring criteria found"
                description="HR has not configured criteria for this application’s position."
              />
            </div>
          ) : null}
        </section>
      )}

      <section
        className="rounded-md border border-line bg-panel"
        aria-labelledby="physical-documents-heading"
      >
        <div className="border-b border-line-subtle p-5">
          <h2
            className="text-lg font-semibold text-ink"
            id="physical-documents-heading"
          >
            Physical document authenticity
          </h2>
          <p className="mt-1 text-sm text-muted">
            This review records the physical originals. School ratings and
            physical checks can continue while central online review is pending;
            the two statuses are tracked separately.
          </p>
          <p
            className="mt-2 rounded-sm border border-line-subtle bg-primary-light dark:bg-panel p-3 text-sm text-muted"
            role="status"
          >
            {documentReviewUnavailable
              ? "Central online review status is unavailable. Refresh to check which required documents are verified."
              : requiredDocumentsVerified
                ? "All required documents have passed central online review."
                : "Central online review is pending or a required document needs resubmission. School ratings and physical checks may continue in parallel."}
          </p>
          <p className="mt-2 text-sm text-muted" role="status">
            {documentReviewerAssignment
              ? `${documentReviewerAssignment.display_name_snapshot} is assigned as Physical Document Reviewer · ${physicalReviewProgress}.`
              : `No Physical Document Reviewer is assigned yet. ${workspace.isHead ? "Add one from the school team page." : "Ask your School Head to assign one."}`}
          </p>
        </div>
        {documentsResult.data?.length ? (
          <ul className="divide-y divide-line-subtle">
            {documentsResult.data.map((document) => {
              const finding = currentFindings.get(document.document_id);
              const physicalStatus =
                finding?.finding === "LEGITIMATE"
                  ? "VERIFIED"
                  : finding?.finding === "NOT_LEGITIMATE"
                    ? "REJECTED"
                    : "PENDING";
              const physicalStatusLabel =
                finding?.finding === "LEGITIMATE"
                  ? "Verified"
                  : finding
                    ? formatFinding(finding.finding)
                    : "Awaiting review";
              return (
                <li className="p-5" key={document.document_id}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-light text-primary">
                      <DocumentTextIcon aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-ink">
                        {document.document_type}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted">
                        Uploaded{" "}
                        {formatPhilippineDateTime(document.uploaded_at)} ·
                        Online review: {formatFinding(document.document_status)}
                      </p>
                      {finding && (
                        <p className="mt-1 text-xs text-muted">
                          Reviewed by {finding.reviewer_name} ·{" "}
                          {formatPhilippineDateTime(finding.reviewed_at)}
                        </p>
                      )}
                      {finding?.remarks && (
                        <p className="mt-1 text-sm text-muted">
                          Remarks: {finding.remarks}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                      <WorkflowStatusTag
                        status={physicalStatus}
                        label={physicalStatusLabel}
                      />
                      <SchoolDocumentReviewButton
                        applicationId={id}
                        documentId={document.document_id}
                        documentType={document.document_type}
                        canVerify={
                          canReviewPhysicalDocuments && !reviewUnavailableReason
                        }
                        disabledReason={
                          canReviewPhysicalDocuments
                            ? reviewUnavailableReason
                            : "Only the assigned Physical Document Reviewer or School Head can verify these documents."
                        }
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : documentsResult.error ? (
          <p className="p-5 text-sm text-muted" role="status">
            Document information could not be loaded.
          </p>
        ) : (
          <div className="p-5">
            <EmptyState
              compact
              title="No submitted documents"
              description="There are no applicant documents available for a school physical review."
            />
          </div>
        )}
      </section>
    </div>
  );
}
