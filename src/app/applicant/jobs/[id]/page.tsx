import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDaysIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { JobPostingContent } from "@/components/job-postings/JobPostingContent";
import { getApplicantContext } from "@/lib/auth/server";
import { formatDate } from "@/utils/format-date";
import { formatPositionLabel } from "@/utils/format-position-track";
import { calculatePublicTeachingExperience } from "@/utils/calculate-public-teaching-experience";
import { calculateApplicantTrainingHours } from "@/utils/calculate-applicant-training-hours";
import { isDocumentComplianceRejection } from "@/utils/application-resubmission";
import { ApplyButton } from "./components/ApplyButton";
import { JobScoringGuide } from "@/components/scoring/JobScoringGuide";
import type { ScoringRule, EducationLevel } from "@/types/scoring";
import { previewScore, readBands } from "@/utils/scoring";
import { isPostingOpenForApplications } from "@/utils/job-posting-status";
import {
  getJobRequirements,
  getJobRequirementsPdfPath,
  JOB_REQUIREMENTS_BUCKET,
} from "@/utils/job-requirements";

export const metadata = createPageMetadata(
  "Job details",
  "View position requirements, evaluation criteria, and application options.",
);

export default async function ApplicantJobDetailPage({
  params,
}: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [
    { data: job },
    { data: applications, error: applicationsError },
    { data: schools },
  ] = await Promise.all([
    applicant.supabase
      .from("job_postings")
      .select(
        "id, title, description, requirements, requirements_items, slots, deadline, created_at, status",
      )
      .eq("id", id)
      .maybeSingle(),
    applicant.supabase
      .from("applications")
      .select("id, status, status_reason, applied_at, position_id, school_id")
      .eq("job_id", id)
      .eq("applicant_id", applicant.applicant.id)
      .order("applied_at", { ascending: false }),
    applicant.supabase
      .from("schools")
      .select("id, name, district")
      .eq("is_active", true)
      .order("district")
      .order("name"),
  ]);

  // Use the request's time so a long-running server doesn't keep stale deadlines.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  if (!job) notFound();
  if (applicationsError) {
    return (
      <EmptyState
        description="Refresh the page to try loading your applications for this posting."
        title="Application status unavailable"
      />
    );
  }
  const existingApplications = applications ?? [];
  const initialSchoolId =
    existingApplications.find((application) => application.school_id)
      ?.school_id ?? "";
  const acceptingApplications = isPostingOpenForApplications(job, nowMs);
  const postingDisplayStatus = acceptingApplications
    ? "OPEN"
    : job.status === "OPEN"
      ? "EXPIRED"
      : "CLOSED";

  const requirements = getJobRequirements(
    job.requirements_items,
    job.requirements,
  );
  const { data: requirementsPdf } = await applicant.supabase.storage
    .from(JOB_REQUIREMENTS_BUCKET)
    .createSignedUrl(getJobRequirementsPdfPath(job.id), 3600);
  const requirementsPdfUrl = requirementsPdf?.signedUrl ?? null;

  const { data: jobPositions, error: jobPositionsError } =
    await applicant.supabase
      .from("job_posting_positions")
      .select("position_id, weight_profile_id")
      .eq("job_id", job.id);
  if (jobPositionsError) {
    return (
      <EmptyState
        description="Refresh the page to try loading the positions for this posting."
        title="Positions unavailable"
      />
    );
  }
  const linkedPositions = jobPositions ?? [];
  const positionIds = linkedPositions.map(
    (jobPosition) => jobPosition.position_id,
  );
  const positionsResult = positionIds.length
    ? await applicant.supabase
        .from("positions")
        .select(
          "id, title, base_qualification_level, base_training_increment_level, base_experience_increment_level, application_type(name)",
        )
        .in("id", positionIds)
        .order("title")
    : { data: [], error: null };
  if (positionsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the positions for this posting."
        title="Positions unavailable"
      />
    );
  }
  const availablePositions = positionsResult.data ?? [];
  const nonTeachingIds = availablePositions.filter((position) => position.application_type?.name === "non-teaching").map((position) => position.id);
  const postingRequirementsResult = nonTeachingIds.length
    ? await applicant.supabase.from("non_teaching_posting_requirements")
        .select("position_id, qualification_notes, required_document_type_ids")
        .eq("job_id", job.id).in("position_id", nonTeachingIds)
    : { data: [], error: null };
  if (postingRequirementsResult.error) {
    return <EmptyState title="Position requirements unavailable" description="Refresh this page to try again." />;
  }
  const postingRequirements = new Map((postingRequirementsResult.data ?? []).map((item) => [item.position_id, item]));
  const extraDocumentTypeIds = [...new Set((postingRequirementsResult.data ?? []).flatMap((item) => item.required_document_type_ids))];
  const [extraTypesResult, extraDocumentsResult] = await Promise.all([
    extraDocumentTypeIds.length ? applicant.supabase.from("document_types").select("id, name").in("id", extraDocumentTypeIds) : Promise.resolve({ data: [], error: null }),
    extraDocumentTypeIds.length ? applicant.supabase.from("documents").select("document_type_id, status, version").eq("applicant_id", applicant.applicant.id).in("document_type_id", extraDocumentTypeIds).order("version", { ascending: false }) : Promise.resolve({ data: [], error: null }),
  ]);
  if (extraTypesResult.error || extraDocumentsResult.error) {
    return <EmptyState title="Document requirements unavailable" description="Refresh this page to try again." />;
  }
  const extraTypeNames = new Map((extraTypesResult.data ?? []).map((item) => [item.id, item.name]));
  const latestExtraDocuments = new Map<string, string>();
  for (const document of extraDocumentsResult.data ?? []) {
    if (!latestExtraDocuments.has(document.document_type_id)) latestExtraDocuments.set(document.document_type_id, document.status);
    if (["Transcript of Records", "Diploma or Certificate of Graduation"].includes(extraTypeNames.get(document.document_type_id) ?? "") && document.status === "VERIFIED") {
      latestExtraDocuments.set(document.document_type_id, "VERIFIED");
    }
  }
  const availablePositionIds = new Set(
    availablePositions.map((position) => position.id),
  );
  const availableLinks = linkedPositions.filter((jobPosition) =>
    availablePositionIds.has(jobPosition.position_id),
  );
  const weightsResult = availableLinks.length
    ? await applicant.supabase
        .from("position_criterion_weights")
        .select("profile_id, criterion_id, points, minimum_level, bands")
        .in(
          "profile_id",
          availableLinks.map((jobPosition) => jobPosition.weight_profile_id),
        )
    : { data: [], error: null };
  if (weightsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the criteria for this posting."
        title="Position criteria unavailable"
      />
    );
  }
  const criterionIds = [
    ...new Set((weightsResult.data ?? []).map((weight) => weight.criterion_id)),
  ];
  const criteriaResult = criterionIds.length
    ? await applicant.supabase
        .from("position_criteria")
        .select("id, criterion_key, title, display_order")
        .in("id", criterionIds)
        .order("display_order")
    : { data: [], error: null };
  if (criteriaResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading the criteria for this posting."
        title="Position criteria unavailable"
      />
    );
  }

  const criteriaById = new Map(
    (criteriaResult.data ?? []).map((criterion) => [criterion.id, criterion]),
  );
  const weightsByProfile = new Map<
    string,
    Array<{
      id: string;
      key: string;
      title: string;
      points: number;
      displayOrder: number;
      rule: ScoringRule;
    }>
  >();
  for (const weight of weightsResult.data ?? []) {
    const criterion = criteriaById.get(weight.criterion_id);
    if (!criterion) continue;
    const profileWeights = weightsByProfile.get(weight.profile_id) ?? [];
    profileWeights.push({
      id: criterion.id,
      key: criterion.criterion_key,
      title: criterion.title,
      points: weight.points,
      displayOrder: criterion.display_order,
      rule: {
        criterion_id: criterion.id,
        criterion_key: criterion.criterion_key,
        title: criterion.title,
        points: weight.points,
        minimum_level: weight.minimum_level,
        bands: readBands(weight.bands),
      },
    });
    weightsByProfile.set(weight.profile_id, profileWeights);
  }
  const linkByPosition = new Map(
    availableLinks.map((jobPosition) => [jobPosition.position_id, jobPosition]),
  );
  const positions = availablePositions.map((position) => {
    const link = linkByPosition.get(position.id);
    const criteria = link
      ? (weightsByProfile.get(link.weight_profile_id) ?? []).sort(
          (first, second) => first.displayOrder - second.displayOrder,
        )
      : [];
    const scoringRules = criteria.map((criterion) => criterion.rule);
    return {
      ...position,
      qualificationNotes: postingRequirements.get(position.id)?.qualification_notes ?? null,
      requirementsConfigured: position.application_type?.name !== "non-teaching" || postingRequirements.has(position.id),
      requiredDocuments: (postingRequirements.get(position.id)?.required_document_type_ids ?? []).map((typeId) => ({
        id: typeId,
        name: extraTypeNames.get(typeId) ?? "Required document",
        ready: ["FOR_REVIEW", "VERIFIED"].includes(latestExtraDocuments.get(typeId) ?? ""),
      })),
      criteria,
      scoringRules,
      base_qualification_level:
        scoringRules.find((rule) => rule.criterion_key === "EDUCATION")
          ?.minimum_level ?? null,
      base_training_increment_level:
        scoringRules.find((rule) => rule.criterion_key === "TRAINING")
          ?.minimum_level ?? null,
      base_experience_increment_level:
        scoringRules.find((rule) => rule.criterion_key === "EXPERIENCE")
          ?.minimum_level ?? null,
    };
  });
  if (positions.some((position) => position.criteria.length === 0)) {
    return (
      <EmptyState
        description="Contact HR to configure the missing scoring profile before applications can be submitted."
        title="Position criteria unavailable"
      />
    );
  }

  const [
    { data: submittedPds, error: pdsError },
    { data: certificateType, error: certificateTypeError },
    documentStatusResult,
  ] = await Promise.all([
    applicant.supabase
      .from("pds_versions")
      .select("id, version_no")
      .eq("applicant_id", applicant.applicant.id)
      .eq("status", "SUBMITTED")
      .order("version_no", { ascending: false })
      .limit(1)
      .maybeSingle(),
    applicant.supabase
      .from("document_types")
      .select("id")
      .eq("name", "Training and Seminar Certificates")
      .maybeSingle(),
    applicant.supabase
      .from("v_applicant_document_status")
      .select("status, required_document_count, verified_required_count")
      .eq("applicant_id", applicant.applicant.id)
      .maybeSingle(),
  ]);

  if (pdsError || certificateTypeError || documentStatusResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading your document eligibility and training records."
        title="Application eligibility unavailable"
      />
    );
  }
  const documentStatus = documentStatusResult.data ?? {
    status: "INCOMPLETE",
    required_document_count: 0,
    verified_required_count: 0,
  };

  const [
    learningResult,
    certificatesResult,
    educationResult,
    workExperienceResult,
  ] = await Promise.all([
    submittedPds
      ? applicant.supabase
          .from("pds_learning_development")
          .select("id, hours")
          .eq("pds_version_id", submittedPds.id)
      : Promise.resolve({ data: [], error: null }),
    certificateType
      ? applicant.supabase
          .from("documents")
          .select(
            "id, training_hours, ocr_training_hours, pds_learning_development_id, replaces_document_id, uploaded_at, version",
          )
          .eq("applicant_id", applicant.applicant.id)
          .eq("document_type_id", certificateType.id)
          .order("uploaded_at", { ascending: false })
          .order("version", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    submittedPds
      ? applicant.supabase
          .from("pds_education")
          .select("qualification_level")
          .eq("pds_version_id", submittedPds.id)
      : Promise.resolve({ data: [], error: null }),
    submittedPds
      ? applicant.supabase
          .from("pds_work_experience")
          .select("date_from, date_to, is_gov_service, position_title")
          .eq("pds_version_id", submittedPds.id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (
    learningResult.error ||
    certificatesResult.error ||
    educationResult.error ||
    workExperienceResult.error
  ) {
    return (
      <EmptyState
        description="Refresh the page to try loading your PDS and scoring information."
        title="Application points unavailable"
      />
    );
  }

  const certificateIds = (certificatesResult.data ?? []).map(
    (certificate) => certificate.id,
  );
  const trainingReviewsResult = certificateIds.length
    ? await applicant.supabase
        .from("document_reviews")
        .select(
          "id, document_id, status, confirmed_training_hours, reviewed_at",
        )
        .in("document_id", certificateIds)
        .order("reviewed_at", { ascending: false })
        .order("id", { ascending: false })
    : { data: [], error: null };
  if (trainingReviewsResult.error) {
    return (
      <EmptyState
        description="Refresh the page to try loading evaluator-confirmed training hours."
        title="Training points unavailable"
      />
    );
  }

  const trainingHours = calculateApplicantTrainingHours(
    learningResult.data ?? [],
    certificatesResult.data ?? [],
    trainingReviewsResult.data ?? [],
  );
  const applicantQualificationLevel = (educationResult.data ?? []).reduce<
    number | null
  >(
    (highest, education) =>
      education.qualification_level !== null &&
      (highest === null || education.qualification_level > highest)
        ? education.qualification_level
        : highest,
    null,
  );
  const publicTeachingExperience = calculatePublicTeachingExperience(
    workExperienceResult.data ?? [],
  );
  const positionsWithScoringPoints = positions.map((position) => {
    const educationRule = position.scoringRules.find(
      (rule) => rule.criterion_key === "EDUCATION",
    );
    const trainingRule = position.scoringRules.find(
      (rule) => rule.criterion_key === "TRAINING",
    );
    const experienceRule = position.scoringRules.find(
      (rule) => rule.criterion_key === "EXPERIENCE",
    );
    return {
      ...position,
      educationPoints: educationRule
        ? previewScore(educationRule, applicantQualificationLevel)
        : null,
      trainingPoints: trainingRule
        ? previewScore(
            trainingRule,
            Math.min(31, Math.floor(trainingHours / 8) + 1),
          )
        : null,
      experiencePoints: experienceRule
        ? previewScore(experienceRule, publicTeachingExperience.incrementLevel)
        : null,
      qualifyingExperienceMonths: publicTeachingExperience.qualifyingMonths,
      experienceIncrementLevel: publicTeachingExperience.incrementLevel,
    };
  });
  const { data: educationLevelsData } = await applicant.supabase
    .from("education_levels")
    .select("qualification_level, description")
    .order("qualification_level");
  const educationLevels = (educationLevelsData ?? []) as EducationLevel[];

  const applicationsByPosition = new Map<
    string,
    (typeof existingApplications)[number]
  >();
  for (const application of existingApplications) {
    if (application.position_id) {
      applicationsByPosition.set(application.position_id, application);
    }
  }
  const positionsWithApplications = positionsWithScoringPoints.map(
    (position) => ({
      ...position,
      application: applicationsByPosition.get(position.id) ?? null,
    }),
  );
  const legacyApplication = existingApplications.find(
    (application) => application.position_id === null,
  );
  const positionsAvailableToApply = positionsWithApplications.filter(
    (position) =>
      !position.application ||
      isDocumentComplianceRejection(
        position.application.status,
        position.application.status_reason,
      ),
  );
  const initialPositionIds = positionsWithApplications
    .filter(
      (position) =>
        position.application &&
        isDocumentComplianceRejection(
          position.application.status,
          position.application.status_reason,
        ),
    )
    .map((position) => position.id);
  const requiredDocumentsReady = ["APPROVED", "FOR_REVIEW"].includes(
    documentStatus.status,
  );

  return (
    <>
      <PageHeader
        backHref="/applicant/jobs"
        backLabel="Back to jobs"
        description={
          existingApplications.length
            ? "Review your position-specific applications for this posting."
            : acceptingApplications
              ? "Review the position details, then choose one or more positions to apply for."
              : "Review the expired posting details. Applications are closed."
        }
        eyebrow="Job posting"
        title={job.title}
      />
      <article className="mt-6 overflow-hidden rounded-lg border border-line bg-panel shadow-none">
        <div className="flex flex-wrap items-center gap-3 px-5 pt-5 sm:px-7 sm:pt-7">
          <WorkflowStatusTag status={postingDisplayStatus} />
          <span className="text-sm text-muted">
            Posted {formatDate(job.created_at)}
          </span>
        </div>

        <dl className="mx-5 mt-5 grid gap-3 rounded-xl bg-panel-muted p-4 sm:mx-7 sm:grid-cols-2 sm:gap-6 sm:p-5">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-light text-primary"
            >
              <UserGroupIcon className="size-5" />
            </span>
            <div>
              <dt className="text-xs font-medium text-muted">
                Available positions
              </dt>
              <dd className="mt-0.5 text-base font-semibold text-ink">
                {job.slots}
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-light text-primary"
            >
              <CalendarDaysIcon className="size-5" />
            </span>
            <div>
              <dt className="text-xs font-medium text-muted">
                Application deadline
              </dt>
              <dd className="mt-0.5 text-base font-semibold text-ink">
                {job.deadline ? formatDate(job.deadline) : "Not specified"}
              </dd>
            </div>
          </div>
        </dl>

        <div className="px-5 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-7">
          <div className="w-full">
            <JobPostingContent
              description={job.description}
              requirements={requirements}
              requirementsPdfUrl={requirementsPdfUrl}
            />

            {positions.some((position) => position.application_type?.name === "teaching") && <JobScoringGuide
              positions={positions.filter((position) => position.application_type?.name === "teaching")}
              educationLevels={educationLevels}
            />}
            {positions.some((position) => position.application_type?.name === "non-teaching") && (
              <section className="border-t border-line-subtle py-6">
                <h2 className="text-lg font-semibold text-ink">Division Office assessment</h2>
                <p className="mt-2 text-sm text-muted">Non-teaching applications go directly to the Division Office. Its assessor scores the position criteria after document review.</p>
                <ul className="mt-4 space-y-3">{positions.filter((position) => position.application_type?.name === "non-teaching").map((position) => (
                  <li className="rounded-lg border border-line bg-panel-muted p-4" key={position.id}>
                    <h3 className="font-semibold text-ink">{position.title}</h3>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{position.qualificationNotes ?? "Position requirements are unavailable. Contact HR."}</p>
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Additional required documents</p>
                    {position.requiredDocuments.length ? <ul className="mt-1 list-disc pl-5 text-sm text-ink">{position.requiredDocuments.map((document) => <li key={document.id}>{document.name} — {document.ready ? "Submitted for review" : "Upload and submit before applying"}</li>)}</ul> : <p className="mt-1 text-sm text-muted">No additional documents for this position.</p>}
                    <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Assessment criteria</p>
                    <ul className="mt-1 grid gap-1 text-sm text-ink sm:grid-cols-2">{position.criteria.map((criterion) => <li key={criterion.id}>{criterion.title}: up to {criterion.points} points</li>)}</ul>
                  </li>
                ))}</ul>
              </section>
            )}

            {existingApplications.length > 0 && (
              <section className="mt-6 rounded-xl border border-line bg-panel-muted p-4 sm:p-5">
                <h2 className="text-sm font-semibold text-ink">
                  Your applications for this posting
                </h2>
                <ul className="mt-3 divide-y divide-line">
                  {existingApplications.map((application) => {
                    const position = positions.find(
                      (item) => item.id === application.position_id,
                    );
                    const canResubmit = isDocumentComplianceRejection(
                      application.status,
                      application.status_reason,
                    );
                    const positionLabel = position
                      ? formatPositionLabel(
                          position.title,
                          position.application_type?.name ?? "",
                        )
                      : application.position_id
                        ? "Position unavailable"
                        : "Position not recorded";
                    const schoolName = schools?.find(
                      (school) => school.id === application.school_id,
                    )?.name;

                    return (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        key={application.id}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-ink">
                              {positionLabel}
                            </p>
                            <WorkflowStatusTag status={application.status} />
                            {canResubmit && (
                              <span className="rounded-full bg-warning/10 px-2.5 py-1 text-xs font-semibold text-warning">
                                Documents need corrections
                              </span>
                            )}
                          </div>
                          {position?.application_type?.name === "non-teaching" ? <p className="mt-1 text-xs text-muted">Assessment destination: Division Office</p> : application.school_id && (
                            <p className="mt-1 text-xs text-muted">
                              School: {schoolName ?? "Selected school"}
                            </p>
                          )}
                          {application.status_reason && (
                            <p className="mt-1 text-sm leading-5 text-muted">
                              {application.status_reason}
                            </p>
                          )}
                        </div>
                        <Link
                          className="inline-flex min-h-11 shrink-0 items-center rounded-sm text-sm font-semibold text-primary hover:text-primary-dark"
                          href={`/applicant/applications/${application.id}`}
                        >
                          View application
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <section className="pt-5">
              <div className="w-full space-y-5">
                {!acceptingApplications ? (
                  <p className="text-sm text-muted">
                    This posting is closed and no longer accepts new
                    applications or resubmissions.
                  </p>
                ) : !applicant.profile.has_submitted_pds ? (
                  <Link
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    href="/applicant/pds"
                  >
                    Complete your PDS first
                  </Link>
                ) : !requiredDocumentsReady ? (
                  <div className="max-w-md rounded-xl border border-warning/30 bg-warning/10 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-ink">
                        Required documents
                      </p>
                      <WorkflowStatusTag status={documentStatus.status} />
                    </div>
                    <p className="mt-2 text-sm leading-6 text-muted">
                      Upload every required document and submit it for review
                      before applying or resubmitting. The Document Reviewer can
                      finish verification after your application is filed.
                    </p>
                    <Link
                      className="mt-3 inline-flex min-h-11 items-center rounded-sm bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-dark"
                      href="/applicant/documents"
                    >
                      Go to documents
                    </Link>
                  </div>
                ) : legacyApplication ? (
                  <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm leading-6 text-ink">
                    This existing application does not have a position recorded.
                    Contact HR before applying for additional positions in this
                    posting.
                  </div>
                ) : positions.length === 0 ? (
                  <EmptyState
                    compact
                    description="Contact HR for assistance."
                    title="No positions available"
                  />
                ) : positionsAvailableToApply.length > 0 ? (
                  <div className="space-y-7">{["teaching", "non-teaching"].map((track) => {
                    const trackPositions = positionsWithApplications.filter((position) => position.application_type?.name === track);
                    if (!trackPositions.some((position) => positionsAvailableToApply.some((available) => available.id === position.id))) return null;
                    return <section key={track} className="space-y-3"><h2 className="text-lg font-semibold text-ink">Apply for {track} positions</h2><ApplyButton
                      initialPositionIds={initialPositionIds.filter((positionId) => trackPositions.some((position) => position.id === positionId))}
                      initialSchoolId={track === "teaching" ? initialSchoolId : ""}
                      jobId={job.id}
                      pdsVersion={submittedPds ? { id: submittedPds.id, version: submittedPds.version_no } : null}
                      documentReadiness={documentStatus}
                      positions={trackPositions}
                      schools={schools ?? []}
                    /></section>;
                  })}</div>
                ) : (
                  <p className="text-sm text-muted">
                    You have already applied for every position available in
                    this posting.
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      </article>
    </>
  );
}
