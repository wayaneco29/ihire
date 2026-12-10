"use client";

import { useMemo, useState, useTransition } from "react";
import { Input, Popconfirm } from "antd";
import {
  AcademicCapIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  UserPlusIcon,
  UserGroupIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { yupResolver } from "@hookform/resolvers/yup";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterTabs, type FilterTabOption } from "@/components/ui/FilterTabs";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import {
  SCHOOL_ROLE_LABELS,
  SCHOOL_ROLES,
  isSchoolRole,
  type SchoolRole,
} from "@/constants/school-roles";
import type { PublicViews } from "@/types/database-views";
import { assignSchoolRole, removeSchoolRole } from "./actions";
import { schoolRoleMemberSchema, type SchoolRoleMemberValues } from "./schema";

type StaffAccount = PublicViews["v_school_head_staff_accounts"]["Row"] & {
  openReviewCount: number | null;
};
type StaffFilter = "all" | "scorers" | "reviewers" | "unassigned";
type Feedback = { text: string; success: boolean };

const SCORER_ROLES: SchoolRole[] = [
  "DEMO_TEACHING_SCORER",
  "NCOI_SCORER",
  "ASSESSMENT_SCORER",
];

const ROLE_BADGE_CLASSES: Record<SchoolRole, string> = {
  DOCUMENT_REVIEWER: "bg-status-info-bg text-status-info-fg",
  DEMO_TEACHING_SCORER: "bg-status-ok-bg text-status-ok-fg",
  NCOI_SCORER: "bg-status-warn-bg text-status-warn-fg",
  ASSESSMENT_SCORER: "bg-primary-light text-primary-dark",
};

function RoleIcon({
  role,
  className,
}: Readonly<{ role: SchoolRole; className?: string }>) {
  if (role === "DOCUMENT_REVIEWER") {
    return <DocumentTextIcon aria-hidden="true" className={className} />;
  }
  if (role === "DEMO_TEACHING_SCORER") {
    return <AcademicCapIcon aria-hidden="true" className={className} />;
  }
  if (role === "NCOI_SCORER") {
    return (
      <ClipboardDocumentCheckIcon aria-hidden="true" className={className} />
    );
  }
  return <CheckCircleIcon aria-hidden="true" className={className} />;
}

function coverageHint(role: SchoolRole, count: number) {
  if (count === 0) return "Needs a first assignment.";
  if (count !== 1) return null;
  if (role === "DOCUMENT_REVIEWER") {
    return "Add a backup reviewer to avoid delays.";
  }
  if (role === "DEMO_TEACHING_SCORER") {
    return "A second scorer lets the school average ratings.";
  }
  return "Add a scorer to share the workload.";
}

function CoverageMetric({
  label,
  count,
  suffix,
  hint,
  role,
}: Readonly<{
  label: string;
  count: number;
  suffix: string;
  hint?: string | null;
  role?: SchoolRole;
}>) {
  const needsCoverage = Boolean(hint && role);
  return (
    <div className="min-w-0 px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-sm ${needsCoverage ? "bg-status-warn-bg text-status-warn-fg" : "bg-primary-light text-primary"}`}
        >
          {role ? (
            <RoleIcon className="size-5" role={role} />
          ) : (
            <UserGroupIcon aria-hidden="true" className="size-5" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-5 text-ink">{label}</p>
          <p className="mt-2 flex items-baseline gap-2 text-muted">
            <span className="font-bricolage text-2xl font-semibold tabular-nums text-ink">
              {count}
            </span>
            <span className="text-sm">{suffix}</span>
          </p>
          {hint && (
            <p
              className={`mt-1 flex items-start gap-1.5 text-xs leading-5 ${needsCoverage ? "text-status-warn-fg" : "text-muted"}`}
            >
              {needsCoverage && (
                <ExclamationTriangleIcon
                  aria-hidden="true"
                  className="mt-0.5 size-3.5 shrink-0"
                />
              )}
              <span>{hint}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function roleDescription(role: SchoolRole) {
  if (role === "DOCUMENT_REVIEWER") {
    return "Reviews the applicant's physical documents and records authenticity findings. Multiple reviewers share the school's document review workload.";
  }
  if (role === "DEMO_TEACHING_SCORER") {
    return "Scores the applicant's demonstration teaching session. Each assigned scorer rates independently, and the ratings are averaged into the final demo score.";
  }
  if (role === "NCOI_SCORER") {
    return "Scores the NCOI criterion independently for assigned applicants. Adding staff lets the school review more applicants at the same time.";
  }
  return "Scores the remaining assessment criteria for assigned applicants. Adding staff lets the school share the review workload.";
}

function RoleBadge({
  role,
  staffName,
  disabled,
  onRemove,
}: Readonly<{
  role: SchoolRole;
  staffName: string;
  disabled: boolean;
  onRemove: () => void;
}>) {
  return (
    <li
      className={`inline-flex min-h-11 max-w-full items-center gap-1 rounded-md px-2.5 py-1 text-sm font-medium ${ROLE_BADGE_CLASSES[role]}`}
    >
      <RoleIcon className="size-4 shrink-0" role={role} />
      <span className="min-w-0 break-words leading-5">
        {SCHOOL_ROLE_LABELS[role]}
      </span>
      <Popconfirm
        cancelText="Keep role"
        description="Any unfinished reviews assigned to this person will return to the school's queue."
        okButtonProps={{ danger: true }}
        okText="Remove role"
        onConfirm={onRemove}
        title={`Remove ${SCHOOL_ROLE_LABELS[role]} from ${staffName}?`}
      >
        <Button
          aria-label={`Remove ${SCHOOL_ROLE_LABELS[role]} from ${staffName}`}
          className="size-11 min-h-11 rounded-full px-0! text-current hover:bg-black/5!"
          disabled={disabled}
          icon={<XMarkIcon className="size-4" />}
          type="button"
          variant="unstyled"
        />
      </Popconfirm>
    </li>
  );
}

export function SchoolTeamManager({
  staff,
}: Readonly<{ staff: StaffAccount[] }>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StaffFilter>("all");
  const [assignmentFeedback, setAssignmentFeedback] = useState<Feedback | null>(
    null,
  );
  const [rosterFeedback, setRosterFeedback] = useState<Feedback | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { isValid },
  } = useForm<SchoolRoleMemberValues>({
    resolver: yupResolver(schoolRoleMemberSchema),
    defaultValues: { profileId: "" },
    mode: "onChange",
  });
  const selectedProfileId = useWatch({ control, name: "profileId" });
  const selectedSchoolRoleValue = useWatch({ control, name: "schoolRole" });
  const selectedSchoolRole =
    selectedSchoolRoleValue && isSchoolRole(selectedSchoolRoleValue)
      ? selectedSchoolRoleValue
      : null;
  const selectedStaff = staff.find(
    (account) => account.profile_id === selectedProfileId,
  );

  const roleCounts = useMemo(() => {
    const counts: Record<SchoolRole, number> = {
      DOCUMENT_REVIEWER: 0,
      DEMO_TEACHING_SCORER: 0,
      NCOI_SCORER: 0,
      ASSESSMENT_SCORER: 0,
    };
    for (const account of staff) {
      for (const role of account.school_roles) {
        if (isSchoolRole(role)) counts[role] += 1;
      }
    }
    return counts;
  }, [staff]);

  const unassignedCount = staff.filter(
    (account) => !account.school_roles.some(isSchoolRole),
  ).length;
  const rolesNeedingFirstAssignment = SCHOOL_ROLES.filter(
    (role) => roleCounts[role] === 0,
  ).length;
  const rolesNeedingBackup = SCHOOL_ROLES.filter(
    (role) => roleCounts[role] === 1,
  ).length;
  const rolesNeedingAttention =
    rolesNeedingFirstAssignment + rolesNeedingBackup;
  const roleCoverageSummary =
    rolesNeedingAttention === 0
      ? "Every role has at least two people"
      : rolesNeedingFirstAssignment > 0 && rolesNeedingBackup > 0
        ? `${rolesNeedingFirstAssignment} ${rolesNeedingFirstAssignment === 1 ? "role needs" : "roles need"} an assignment; ${rolesNeedingBackup} ${rolesNeedingBackup === 1 ? "needs" : "need"} a backup`
        : rolesNeedingFirstAssignment > 0
          ? `${rolesNeedingFirstAssignment} ${rolesNeedingFirstAssignment === 1 ? "role needs" : "roles need"} an assignment`
          : `${rolesNeedingBackup} ${rolesNeedingBackup === 1 ? "role needs" : "roles need"} a backup`;
  const coverageMetrics = [
    ...SCHOOL_ROLES.map((role) => ({
      key: role,
      label: SCHOOL_ROLE_LABELS[role],
      count: roleCounts[role],
      suffix: "assigned",
      hint: coverageHint(role, roleCounts[role]),
      role,
    })),
    {
      key: "unassigned",
      label: "Staff without a role",
      count: unassignedCount,
      suffix: unassignedCount === 1 ? "employee" : "employees",
      hint:
        unassignedCount > 0
          ? "Ready to be assigned."
          : "Everyone has a role.",
      role: undefined,
    },
  ];

  const accountOptions = useMemo(
    () =>
      staff.map((account) => ({
        value: account.profile_id,
        label: account.staff_display_name
          ? `${account.staff_display_name} (${account.email})`
          : account.email,
      })),
    [staff],
  );
  const assignedToSelectedStaff =
    selectedStaff?.school_roles.filter(isSchoolRole) ?? [];
  const availableRoles = SCHOOL_ROLES.filter(
    (role) => !assignedToSelectedStaff.includes(role),
  );
  const roleOptions = availableRoles.map((role) => ({
    label: SCHOOL_ROLE_LABELS[role],
    value: role,
  }));

  const filterOptions: FilterTabOption<StaffFilter>[] = [
    { key: "all", value: "all", label: "All", count: staff.length },
    {
      key: "scorers",
      value: "scorers",
      label: "Scorers",
      count: staff.filter((account) =>
        account.school_roles.some(
          (role) => isSchoolRole(role) && SCORER_ROLES.includes(role),
        ),
      ).length,
    },
    {
      key: "reviewers",
      value: "reviewers",
      label: "Reviewers",
      count: staff.filter((account) =>
        account.school_roles.includes("DOCUMENT_REVIEWER"),
      ).length,
    },
    {
      key: "unassigned",
      value: "unassigned",
      label: "No role",
      count: unassignedCount,
    },
  ];

  const filteredStaff = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();
    return staff.filter((account) => {
      const roles = account.school_roles.filter(isSchoolRole);
      const matchesSearch =
        !searchTerm ||
        `${account.staff_display_name ?? ""} ${account.email}`
          .toLowerCase()
          .includes(searchTerm);
      const matchesFilter =
        filter === "all" ||
        (filter === "scorers" &&
          roles.some((role) => SCORER_ROLES.includes(role))) ||
        (filter === "reviewers" && roles.includes("DOCUMENT_REVIEWER")) ||
        (filter === "unassigned" && roles.length === 0);
      return matchesSearch && matchesFilter;
    });
  }, [filter, search, staff]);

  function submit(values: SchoolRoleMemberValues) {
    setAssignmentFeedback(null);
    startTransition(async () => {
      const result = await assignSchoolRole(values);
      setAssignmentFeedback({ text: result.message, success: result.success });
      if (result.success) {
        reset({ profileId: values.profileId });
        router.refresh();
      }
    });
  }

  function remove(profileId: string, schoolRole: SchoolRole) {
    setRosterFeedback(null);
    startTransition(async () => {
      const result = await removeSchoolRole({ profileId, schoolRole });
      setRosterFeedback({ text: result.message, success: result.success });
      if (result.success) router.refresh();
    });
  }

  function startAssigning(account: StaffAccount) {
    setAssignmentFeedback(null);
    reset({ profileId: account.profile_id });
    document
      .getElementById("school-role-assignment")
      ?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="space-y-5">
      <SurfaceCard
        as="section"
        aria-label="School role coverage"
        className="overflow-hidden p-0"
      >
        <div className="flex flex-col gap-2 border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="font-bricolage text-xl font-semibold leading-tight text-ink">
              Role coverage
            </h2>
            <p className="mt-1 text-sm leading-5 text-muted">
              People assigned to each review role and staff ready to join.
            </p>
          </div>
          <p
            className={`inline-flex min-h-9 w-fit items-center rounded-sm px-3 text-sm font-medium ${rolesNeedingAttention > 0 ? "bg-status-warn-bg text-status-warn-fg" : "bg-status-ok-bg text-status-ok-fg"}`}
          >
            {roleCoverageSummary}
          </p>
        </div>
        <div className="grid divide-y divide-line-subtle sm:grid-cols-2 sm:divide-x xl:grid-cols-5 xl:divide-y-0">
          {coverageMetrics.map((metric) => (
            <CoverageMetric
              count={metric.count}
              hint={metric.hint}
              key={metric.key}
              label={metric.label}
              role={metric.role}
              suffix={metric.suffix}
            />
          ))}
        </div>
      </SurfaceCard>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(18rem,0.78fr)_minmax(0,1.52fr)]">
        <SurfaceCard
          as="section"
          className="min-w-0 scroll-mt-24 overflow-hidden p-0"
          id="school-role-assignment"
        >
          <div className="border-b border-line-subtle px-5 py-4 sm:px-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-sm bg-primary-light text-primary">
                <UserPlusIcon aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 className="font-bricolage text-xl font-semibold leading-tight text-ink">
                  Assign a role
                </h2>
                <p className="mt-1 text-sm leading-5 text-muted">
                  Add a reviewer or scorer to your school team.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {staff.length > 0 ? (
              <form className="space-y-4" onSubmit={handleSubmit(submit)}>
                <FormSelect
                  control={control}
                  filterOption={(input, option) =>
                    String(option?.label ?? "")
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                  label="DepEd employee"
                  name="profileId"
                  onValueChange={(profileId) => {
                    reset({ profileId });
                    setAssignmentFeedback(null);
                  }}
                  options={accountOptions}
                  placeholder="Search by name or email"
                  required
                  showSearch
                  disabled={pending}
                />
                <FormSelect
                  control={control}
                  disabled={
                    !selectedStaff || availableRoles.length === 0 || pending
                  }
                  hint={
                    selectedStaff && availableRoles.length === 0
                      ? "This employee already holds every school role."
                      : undefined
                  }
                  label="School role"
                  name="schoolRole"
                  options={roleOptions}
                  placeholder={
                    !selectedStaff
                      ? "Choose an employee first"
                      : availableRoles.length === 0
                        ? "No roles available"
                        : "Select a role"
                  }
                  required
                />

                {selectedStaff?.school_roles.some(isSchoolRole) && (
                  <div className="rounded-sm border border-line-subtle bg-panel-muted px-3 py-3">
                    <p className="text-xs font-semibold text-muted">
                      Already assigned
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {selectedStaff.school_roles
                        .filter(isSchoolRole)
                        .map((role) => (
                          <li
                            className={`rounded-sm px-2.5 py-1 text-xs font-medium ${ROLE_BADGE_CLASSES[role]}`}
                            key={role}
                          >
                            {SCHOOL_ROLE_LABELS[role]}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

                {selectedStaff && availableRoles.length > 0 && (
                  <div className="border-l-2 border-primary bg-panel-muted px-4 py-3">
                    {selectedSchoolRole ? (
                      <>
                        <p className="font-medium text-ink">
                          {SCHOOL_ROLE_LABELS[selectedSchoolRole]}
                        </p>
                        <p className="mt-1 text-sm leading-5 text-muted">
                          {roleDescription(selectedSchoolRole)}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm leading-5 text-muted">
                        Choose a role to see what the person will handle.
                      </p>
                    )}
                  </div>
                )}

                {assignmentFeedback && (
                  <p
                    className={`rounded-sm px-3 py-2 text-sm leading-5 ${assignmentFeedback.success ? "bg-status-ok-bg text-status-ok-fg" : "bg-status-bad-bg text-status-bad-fg"}`}
                    role="status"
                  >
                    {assignmentFeedback.text}
                  </p>
                )}
                <Button
                  block
                  disabled={
                    !isValid || !selectedStaff || availableRoles.length === 0
                  }
                  icon={<PlusIcon className="size-4" />}
                  loading={pending}
                  type="submit"
                >
                  Assign role
                </Button>
              </form>
            ) : (
              <EmptyState
                compact
                title="No eligible employees found"
                description="Employees need this school set as their work school and a submitted PDS before they can be assigned."
              />
            )}
          </div>
        </SurfaceCard>

        <SurfaceCard
          as="section"
          aria-labelledby="school-team-heading"
          className="min-w-0 overflow-hidden p-0"
        >
          <div className="border-b border-line-subtle px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  className="font-bricolage text-xl font-semibold leading-tight text-ink"
                  id="school-team-heading"
                >
                  School staff
                </h2>
                <p className="mt-1 text-sm leading-5 text-muted">
                  {staff.length} eligible {staff.length === 1 ? "employee" : "employees"}.
                  {" "}Remove a role to return unfinished reviews to the queue.
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              <Input
                allowClear
                aria-label="Search staff by name or email"
                className="w-full"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or email"
                prefix={
                  <MagnifyingGlassIcon
                    aria-hidden="true"
                    className="size-5 text-muted"
                  />
                }
                value={search}
              />
              <FilterTabs
                ariaLabel="Filter school staff"
                appearance="pills"
                className="flex-nowrap overflow-x-auto pb-1"
                mode="buttons"
                onChange={setFilter}
                options={filterOptions}
                value={filter}
              />
            </div>
          </div>

          {rosterFeedback && (
            <p
              className={`mx-5 mt-4 rounded-sm px-3 py-2 text-sm leading-5 sm:mx-6 ${rosterFeedback.success ? "bg-status-ok-bg text-status-ok-fg" : "bg-status-bad-bg text-status-bad-fg"}`}
              role="status"
            >
              {rosterFeedback.text}
            </p>
          )}

          {staff.length > 0 && filteredStaff.length > 0 ? (
            <ul className="divide-y divide-line-subtle">
              {filteredStaff.map((account) => {
                const staffName = account.staff_display_name || account.email;
                const staffRoles = account.school_roles.filter(isSchoolRole);
                return (
                  <li
                    className="flex flex-col gap-4 px-5 py-4 sm:px-6"
                    key={account.profile_id}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-light text-sm font-semibold text-primary"
                      >
                        {staffName.trim().charAt(0).toLocaleUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">
                              {staffName}
                            </p>
                            <p className="mt-0.5 truncate text-sm text-muted">
                              {account.email}
                            </p>
                          </div>
                          {account.openReviewCount !== null && (
                            <span className="inline-flex min-h-8 w-fit shrink-0 items-center rounded-sm bg-panel-muted px-2.5 text-xs font-medium text-muted">
                              {account.openReviewCount} open {account.openReviewCount === 1 ? "review" : "reviews"}
                            </span>
                          )}
                        </div>
                        {staffRoles.length > 0 ? (
                          <ul className="mt-3 flex flex-wrap gap-2">
                            {staffRoles.map((role) => (
                              <RoleBadge
                                disabled={pending}
                                key={role}
                                onRemove={() => remove(account.profile_id, role)}
                                role={role}
                                staffName={staffName}
                              />
                            ))}
                          </ul>
                        ) : (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-muted">No roles yet</p>
                            <Button
                              className="shrink-0"
                              disabled={pending}
                              icon={<PlusIcon className="size-4" />}
                              onClick={() => startAssigning(account)}
                              type="button"
                              variant="bordered"
                            >
                              Assign role
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : staff.length > 0 ? (
            <div className="p-5 sm:p-6">
              <EmptyState
                compact
                title="No staff match this view"
                description="Try another search or choose a different staff filter."
              />
            </div>
          ) : (
            <div className="p-5 sm:p-6">
              <EmptyState
                compact
                title="No eligible employees found"
                description="Employees need this school set as their work school and a submitted PDS before they can be assigned."
              />
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
