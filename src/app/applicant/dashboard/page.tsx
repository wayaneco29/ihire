import { createPageMetadata } from "@/lib/metadata";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { getApplicantContext } from "@/lib/auth/server";
import { formatDate } from "@/utils/format-date";
import { formatPositionLabel } from "@/utils/format-position-track";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { EmptyState } from "@/components/ui/EmptyState";
import { DashboardSections } from "./components/DashboardSections";

export const metadata = createPageMetadata(
  "Applicant dashboard",
  "Track your applications, upcoming activities, and recruitment progress.",
);

export default async function ApplicantDashboardPage() {
  const applicant = await getApplicantContext();
  if (!applicant) redirect("/");

  const [
    pdsResult,
    applicationsResult,
    documentsResult,
    documentStatusResult,
    typesResult,
    notificationsResult,
    unreadNotificationsResult,
  ] = await Promise.all([
    applicant.supabase
      .from("pds_versions")
      .select("id, status, version_no, submitted_at, updated_at")
      .eq("applicant_id", applicant.applicant.id)
      .order("version_no", { ascending: false })
      .limit(3),
    applicant.supabase
      .from("applications")
      .select("id, job_id, position_id, school_id, assessment_destination, status, applied_at")
      .eq("applicant_id", applicant.applicant.id)
      .order("applied_at", { ascending: false }),
    applicant.supabase
      .from("documents")
      .select("id, document_type_id, status, uploaded_at, version")
      .eq("applicant_id", applicant.applicant.id)
      .order("version", { ascending: false }),
    applicant.supabase
      .from("v_applicant_document_status")
      .select("required_document_count, verified_required_count")
      .eq("applicant_id", applicant.applicant.id)
      .maybeSingle(),
    applicant.supabase.from("document_types").select("id, name"),
    applicant.supabase
      .from("notifications")
      .select("id, title, body, created_at, is_read")
      .eq("user_id", applicant.user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    applicant.supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", applicant.user.id)
      .eq("is_read", false),
  ]);

  const applications = applicationsResult.data ?? [];
  const jobIds = [
    ...new Set(applications.map((application) => application.job_id)),
  ];
  const jobsResult = jobIds.length
    ? await applicant.supabase
        .from("job_postings")
        .select("id, title, evaluation_scheduled_at")
        .in("id", jobIds)
    : { data: [], error: null };
  const jobById = new Map(
    (jobsResult.data ?? []).map((job) => [job.id, job] as const),
  );
  const schoolIds = [...new Set(applications.map((application) => application.school_id).filter((id): id is string => id !== null))];
  const schoolsResult = schoolIds.length ? await applicant.supabase.from("schools").select("id, name").in("id", schoolIds) : { data: [], error: null };
  const schoolNames = new Map((schoolsResult.data ?? []).map((school) => [school.id, school.name]));
  const positionIds = [
    ...new Set(
      applications
        .map((application) => application.position_id)
        .filter((positionId): positionId is string => positionId !== null),
    ),
  ];
  const positionsResult = positionIds.length
    ? await applicant.supabase
        .from("positions")
        .select("id, title, application_type(name)")
        .in("id", positionIds)
    : { data: [], error: null };
  const positionTitles = new Map(
    (positionsResult.data ?? []).map(
      (position) =>
        [
          position.id,
          formatPositionLabel(
            position.title,
            position.application_type?.name ?? "",
          ),
        ] as const,
    ),
  );
  const dashboardApplications = applications.map((application) => ({
    ...application,
    evaluation_scheduled_at:
      jobById.get(application.job_id)?.evaluation_scheduled_at ?? null,
    jobTitle: jobById.get(application.job_id)?.title ?? "Job posting",
    positionLabel: application.position_id
      ? (positionTitles.get(application.position_id) ?? "Position unavailable")
      : "Position not recorded",
    destination: application.assessment_destination === "DIVISION_OFFICE" ? "Division Office" : application.school_id ? schoolNames.get(application.school_id) ?? "Selected school" : "Destination unavailable",
  }));

  if (applicationsResult.error || jobsResult.error || positionsResult.error || schoolsResult.error ||
      documentsResult.error || typesResult.error || documentStatusResult.error ||
      notificationsResult.error || unreadNotificationsResult.error) {
    return <EmptyState title="Dashboard temporarily unavailable" description="Your latest workspace data could not be loaded. Refresh the page to try again." />;
  }

  const documentTypes = new Map(
    (typesResult.data ?? []).map((type) => [type.id, type.name] as const),
  );
  const latestDocuments = new Map<
    string,
    {
      id: string;
      status: string;
      uploaded_at: string;
      version: number;
      typeName: string;
    }
  >();
  for (const document of documentsResult.data ?? []) {
    if (!latestDocuments.has(document.document_type_id)) {
      latestDocuments.set(document.document_type_id, {
        id: document.id,
        status: document.status,
        uploaded_at: document.uploaded_at,
        version: document.version,
        typeName: documentTypes.get(document.document_type_id) ?? "Document",
      });
    }
  }

  const versions = pdsResult.data ?? [];
  const draft = versions.find((version) => version.status === "DRAFT");
  const submitted = versions.find((version) => version.status === "SUBMITTED");
  const pdsStatus = pdsResult.error
    ? "UNAVAILABLE"
    : draft
      ? "DRAFT"
      : submitted
        ? "SUBMITTED"
        : "NOT_STARTED";
  const unreadCount = unreadNotificationsResult.count ?? 0;
  const latestApplication = dashboardApplications[0] ?? null;
  const secondaryApplications = dashboardApplications.slice(1);
  const applicationResult =
    latestApplication &&
    [
      "HIRED",
      "QUALIFIED",
      "NOT_QUALIFIED",
      "NOT_SELECTED",
      "REJECTED",
    ].includes(latestApplication.status);
  const applicationHeadline = !latestApplication
    ? "Your next opportunity starts here."
    : latestApplication.status === "HIRED"
      ? `You’re hired for ${latestApplication.jobTitle}.`
      : latestApplication.status === "QUALIFIED"
        ? `You’re qualified for ${latestApplication.jobTitle}.`
        : latestApplication.status === "NOT_QUALIFIED"
          ? `Your application for ${latestApplication.jobTitle} was not qualified.`
          : latestApplication.status === "NOT_SELECTED"
            ? `You were not selected for ${latestApplication.jobTitle} because all hiring slots were filled.`
            : latestApplication.status === "REJECTED"
              ? `Your application for ${latestApplication.jobTitle} was rejected.`
              : latestApplication.status === "ASSESSMENT_SCORED"
                  ? `Your assessment for ${latestApplication.jobTitle} has been scored. The School Head's decision is pending.`
                  : latestApplication.evaluation_scheduled_at
                    ? `Evaluation for ${latestApplication.jobTitle} is scheduled for ${formatPhilippineDateTime(latestApplication.evaluation_scheduled_at)}.`
                    : `Your application for ${latestApplication.jobTitle} is in progress.`;
  const secondaryApplication = secondaryApplications[0];
  const secondaryStatusLabel = secondaryApplication
    ? ({
        HIRED: "Hired",
        QUALIFIED: "Qualified",
        NOT_QUALIFIED: "Not qualified",
        REJECTED: "Rejected",
        NOT_SELECTED: "Not selected",
        ASSESSMENT_SCORED: "Assessment scored",
        UNDER_EVALUATION: "Under evaluation",
        SUBMITTED: "Submitted",
      }[secondaryApplication.status] ?? "In progress")
    : null;
  const applicationSummary =
    secondaryApplication && secondaryApplications.length === 1
      ? `Your other application, ${secondaryApplication.jobTitle}, is ${secondaryStatusLabel}.`
      : secondaryApplications.length > 1
        ? `You have ${secondaryApplications.length} other applications to track.`
        : latestApplication
          ? `Applied ${formatDate(latestApplication.applied_at)}.`
          : "Browse open positions and take the next step in your career.";

  return (
    <div className="mx-auto max-w-[1240px] [&_h1]:text-[28px] [&_h1]:font-bold [&_h1]:tracking-[-0.01em] sm:[&_h1]:text-[34px]">
      <PageHeader
        divider={false}
        description="Track your applications, Personal Data Sheet, documents, and notifications."
        title={
          applicant.profile.is_deped_employee
            ? "DepEd employee dashboard"
            : "Applicant dashboard"
        }
      />

      <section
        aria-label="Application result"
        className="relative mt-5 overflow-hidden rounded-lg border border-line bg-panel p-6 sm:px-8 sm:py-7"
      >
        <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-30 size-[520px] opacity-25 [background:repeating-conic-gradient(from_180deg_at_100%_0%,var(--brand-gold)_0_5deg,transparent_5deg_10deg)] [mask-image:radial-gradient(circle_at_100%_0%,black_0,transparent_70%)]" />
        <p className="relative text-xs font-medium text-muted">
          {applicationResult ? "Application result" : "Your applications"}
        </p>
        <div className="relative mt-2 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <h2 className="text-[22px] font-bold leading-snug text-ink sm:text-[26px]">
              {applicationHeadline}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              {applicationSummary}
            </p>
          </div>
          <Link
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-primary px-6 text-base font-semibold text-on-primary hover:bg-primary-dark"
            href={
              latestApplication ? "/applicant/applications" : "/applicant/jobs"
            }
          >
            {latestApplication ? "View my applications" : "Browse jobs"}
          </Link>
        </div>
      </section>

      <section
        aria-label="Personal data sheet status"
        className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel px-6 py-2"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm font-medium text-ink">Personal data sheet</p>
          <WorkflowStatusTag appearance="seal" status={pdsStatus} />
          <p className="text-xs text-muted">
            {pdsResult.error
              ? "Status unavailable"
              : draft
                ? `Draft version ${draft.version_no} · Last saved ${formatDate(draft.updated_at)}`
                : submitted
                  ? `Version ${submitted.version_no} · Submitted ${formatDate(submitted.submitted_at)}`
                  : "Complete your profile"}
          </p>
        </div>
        <Link
          className="inline-flex min-h-11 items-center rounded-sm px-3 text-sm font-semibold text-primary hover:bg-primary-light"
          href={pdsResult.error ? "/applicant/dashboard" : "/applicant/pds"}
        >
          {pdsResult.error
            ? "Refresh"
            : draft
              ? "Continue personal data sheet"
              : submitted
                ? "View personal data sheet"
                : "Start personal data sheet"}
        </Link>
      </section>

      <DashboardSections
        applications={dashboardApplications}
        documents={[...latestDocuments.values()]}
        documentStatus={
          documentStatusResult.error ? null : documentStatusResult.data
        }
        notifications={notificationsResult.data ?? []}
        unreadCount={unreadCount}
      />
    </div>
  );
}
