"use client";

import { useState, useTransition } from "react";
import {
  ArrowsRightLeftIcon,
  Bars3Icon,
  BriefcaseIcon,
  DocumentTextIcon,
  HomeIcon,
  ShieldCheckIcon,
  UserIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Modal, Radio } from "antd";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useAppShell } from "@/context/AppShellContext";
import { useAuth } from "@/context/AuthContext";
import { ROLE_LABELS, type UserRole } from "@/constants/roles";
import { SCHOOL_ROLE_LABELS } from "@/constants/school-roles";
import { ROLE_HOME, roleForPathname } from "@/lib/auth/role-routing";
import { cn } from "@/utils/cn";
import { NotificationBell } from "./NotificationBell";
import { ThemeSwitcher } from "./ThemeSwitcher";

type WorkspaceRole = Exclude<UserRole, "EVALUATOR">;
type WorkspaceIconKind =
  | "applicant"
  | "school"
  | "documents"
  | "business"
  | "admin";
type WorkspaceOption = {
  key: string;
  label: string;
  description: string;
  href: string;
  icon: WorkspaceIconKind;
  isCurrent: boolean;
};

const WORKSPACE_DESCRIPTIONS: Record<WorkspaceRole, string> = {
  APPLICANT: "Apply for jobs and track your applications.",
  DEPED_EMPLOYEE: "Complete your profile and manage your applications.",
  SCHOOL_HEAD: "Manage school review roles, scorers and schedules.",
  DOCUMENT_REVIEWER: "Review applicant documents assigned to your school.",
  DIVISION_ASSESSOR: "Review assigned division-office applications.",
  HR: "Manage recruitment, applicants and school assignments.",
  SDS: "Review division recruitment and hiring decisions.",
  ASDS: "Manage division job postings and recruitment.",
  SUPER_ADMIN: "Manage accounts, access and system settings.",
};

function isWorkspaceRole(role: UserRole): role is WorkspaceRole {
  return role !== "EVALUATOR";
}

function workspaceLabel(role: UserRole, isDepedEmployee: boolean) {
  if (role === "DEPED_EMPLOYEE" || (role === "APPLICANT" && isDepedEmployee)) {
    return ROLE_LABELS.DEPED_EMPLOYEE;
  }
  return ROLE_LABELS[role];
}

function workspaceIconKindForRole(role: WorkspaceRole): WorkspaceIconKind {
  if (role === "APPLICANT" || role === "DEPED_EMPLOYEE") return "applicant";
  if (role === "SCHOOL_HEAD") return "school";
  if (role === "DOCUMENT_REVIEWER") return "documents";
  if (role === "HR" || role === "SDS" || role === "ASDS") return "business";
  return "admin";
}

function WorkspaceIcon({
  kind,
  className,
}: Readonly<{ kind: WorkspaceIconKind; className?: string }>) {
  if (kind === "applicant") {
    return <UserIcon aria-hidden="true" className={className} />;
  }
  if (kind === "school") {
    return <HomeIcon aria-hidden="true" className={className} />;
  }
  if (kind === "documents") {
    return <DocumentTextIcon aria-hidden="true" className={className} />;
  }
  if (kind === "business") {
    return <BriefcaseIcon aria-hidden="true" className={className} />;
  }
  return <ShieldCheckIcon aria-hidden="true" className={className} />;
}

export function Header() {
  const { mobileNavOpen, setMobileNavOpen, mobileHeaderContent } = useAppShell();
  const { user, profile, role, roles, schoolWorkspace, loading } = useAuth();
  const isDepedEmployee =
    profile?.is_deped_employee ??
    (user?.app_metadata?.is_deped_employee === true);
  const pathname = usePathname();
  const router = useRouter();
  const [isSwitching, startSwitchTransition] = useTransition();
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [selectedWorkspaceKey, setSelectedWorkspaceKey] = useState<string | null>(
    null,
  );
  const routeRole = roleForPathname(pathname);
  const activeRole = routeRole && roles.includes(routeRole) ? routeRole : role;
  const globalWorkspaceOptions: WorkspaceOption[] = roles
    .filter(isWorkspaceRole)
    .filter(
      (availableRole) =>
        (availableRole !== "DEPED_EMPLOYEE" || !roles.includes("APPLICANT")) &&
        (!schoolWorkspace ||
          (availableRole !== "SCHOOL_HEAD" &&
            availableRole !== "DOCUMENT_REVIEWER")),
    )
    .map((availableRole) => ({
      key: "role:" + availableRole,
      label: workspaceLabel(availableRole, isDepedEmployee),
      description:
        (availableRole === "DEPED_EMPLOYEE" ||
          (availableRole === "APPLICANT" && isDepedEmployee))
          ? WORKSPACE_DESCRIPTIONS.DEPED_EMPLOYEE
          : WORKSPACE_DESCRIPTIONS[availableRole],
      href: ROLE_HOME[availableRole],
      icon: workspaceIconKindForRole(availableRole),
      isCurrent:
        !pathname.startsWith("/school-work") && activeRole === availableRole,
    }));
  const schoolRoleLabels =
    schoolWorkspace?.schoolRoles.map((schoolRole) => SCHOOL_ROLE_LABELS[schoolRole]) ??
    [];
  const schoolWorkspaceOption: WorkspaceOption | null = schoolWorkspace
    ? {
        key: "school-review",
        label: schoolWorkspace.isHead
          ? "School Head"
          : schoolRoleLabels.length === 1
            ? schoolRoleLabels[0]
            : "School review staff",
        description: schoolWorkspace.isHead
          ? WORKSPACE_DESCRIPTIONS.SCHOOL_HEAD
          : schoolRoleLabels.length === 1
            ? "Review assigned applicant work for " +
              schoolWorkspace.schoolName +
              "."
            : "Review assigned work for " +
              schoolWorkspace.schoolName +
              " as " +
              schoolRoleLabels.join(", ") +
              ".",
        href: "/school-work",
        icon: "school",
        isCurrent:
          pathname.startsWith("/school-work") ||
          (pathname.startsWith("/document-reviewer") &&
            schoolWorkspace.schoolRoles.includes("DOCUMENT_REVIEWER")),
      }
    : null;
  const workspaceOptions = [...globalWorkspaceOptions];
  if (schoolWorkspaceOption) {
    const applicantIndex = workspaceOptions.findIndex(
      (option) =>
        option.key === "role:APPLICANT" ||
        option.key === "role:DEPED_EMPLOYEE",
    );
    workspaceOptions.splice(
      applicantIndex >= 0 ? applicantIndex + 1 : 0,
      0,
      schoolWorkspaceOption,
    );
  }
  const currentWorkspaceKey =
    workspaceOptions.find((option) => option.isCurrent)?.key ?? null;

  const isPdsPage = pathname === "/applicant/pds";
  const mobileTitle = isPdsPage
    ? mobileHeaderContent?.title ?? "Personal Data Sheet"
    : pathname.startsWith("/school-work")
      ? "School review workspace"
      : "Recruitment portal";
  const mobileSubtitle = isPdsPage
    ? mobileHeaderContent?.subtitle ??
      (activeRole
        ? workspaceLabel(activeRole, isDepedEmployee)
        : "Recruitment workspace")
    : pathname.startsWith("/school-work")
      ? schoolWorkspace?.isHead
        ? "School Head"
        : "School review staff"
      : loading
        ? "Loading your account..."
        : activeRole
          ? workspaceLabel(activeRole, isDepedEmployee)
          : "Division of Southern Leyte";

  function openWorkspacePicker() {
    setSelectedWorkspaceKey(
      currentWorkspaceKey ?? workspaceOptions[0]?.key ?? null,
    );
    setWorkspacePickerOpen(true);
  }

  function switchWorkspace() {
    const selectedWorkspace = workspaceOptions.find(
      (option) => option.key === selectedWorkspaceKey,
    );
    if (!selectedWorkspace) return;
    if (selectedWorkspaceKey === currentWorkspaceKey) {
      setWorkspacePickerOpen(false);
      return;
    }
    setWorkspacePickerOpen(false);
    startSwitchTransition(() => {
      router.push(selectedWorkspace.href);
    });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-panel px-3 py-1 print:hidden sm:px-6 sm:py-2 lg:px-10">
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-panel focus:px-4 focus:py-3 focus:text-ink focus:shadow-dropdown"
        href="#main-content"
      >
        Skip to content
      </a>
      <div className="flex min-h-11 flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Button
            aria-label="Open navigation menu"
            aria-controls="mobile-navigation"
            aria-expanded={mobileNavOpen}
            className="shrink-0 px-2 text-muted lg:hidden"
            icon={<Bars3Icon className="size-5" />}
            onClick={() => setMobileNavOpen(true)}
            variant="ghost"
          >
            <span className="sr-only">Menu</span>
          </Button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-ink sm:text-base">
              <span className="sm:hidden">{mobileTitle}</span>
              <span className="hidden sm:inline">Recruitment portal</span>
            </p>
            <p className="truncate text-[11px] leading-tight text-muted sm:text-xs">
              <span className="sm:hidden">{mobileSubtitle}</span>
              <span className="hidden sm:inline">
                {loading
                  ? "Loading your account..."
                  : pathname.startsWith("/school-work")
                    ? schoolWorkspace?.isHead
                      ? "School Head"
                      : "School review staff"
                    : activeRole
                      ? workspaceLabel(activeRole, isDepedEmployee)
                      : "Division of Southern Leyte"}
              </span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {workspaceOptions.length > 1 && (
            <Button
              aria-expanded={workspacePickerOpen}
              aria-haspopup="dialog"
              aria-label="Switch workspace"
              className="min-h-9 gap-1 px-2! text-sm! sm:px-3!"
              icon={<ArrowsRightLeftIcon className="size-4" />}
              onClick={openWorkspacePicker}
              variant="bordered"
            >
              <span className="hidden sm:inline">Switch workspace</span>
              <span className="sm:hidden">Workspace</span>
            </Button>
          )}
          <ThemeSwitcher />
          {user && <NotificationBell />}
        </div>
      </div>
      <Modal
        centered
        closeIcon={<XMarkIcon aria-hidden="true" className="size-5" />}
        closable={!isSwitching}
        destroyOnHidden
        footer={null}
        onCancel={() => {
          if (!isSwitching) setWorkspacePickerOpen(false);
        }}
        open={workspacePickerOpen}
        wrapClassName="!fixed !inset-0 !w-screen"
        title={
          <span className="font-semibold text-lg text-ink">
            Choose a workspace
          </span>
        }
        width={480}
      >
        <div className="pt-1">
          <p className="text-sm leading-6 text-muted">
            Select the role you want to use in the recruitment portal.
          </p>
          <Radio.Group
            aria-label="Available workspaces"
            className="mt-5! flex! w-full! flex-col! gap-2!"
            disabled={isSwitching}
            onChange={(event) =>
              setSelectedWorkspaceKey(event.target.value as string)
            }
            value={selectedWorkspaceKey}
          >
            {workspaceOptions.map((option) => {
              const isSelected = selectedWorkspaceKey === option.key;
              return (
                <Radio
                  className={cn(
                    "m-0! flex! min-h-18! w-full! flex-row-reverse! items-center! gap-3! rounded-lg! border! px-4! py-4! transition-colors! focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary [&_.ant-radio+span]:flex [&_.ant-radio+span]:min-w-0 [&_.ant-radio+span]:flex-1",
                    isSelected
                      ? "border-primary bg-primary-light"
                      : "border-line-strong bg-panel hover:bg-panel-muted",
                  )}
                  key={option.key}
                  value={option.key}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-md",
                        isSelected
                          ? "bg-primary text-on-primary"
                          : "bg-panel-muted text-muted",
                      )}
                    >
                      <WorkspaceIcon className="size-5" kind={option.icon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-ink">
                        {option.label}
                        {option.isCurrent && (
                          <span className="rounded-full border border-line bg-panel px-2 py-0.5 text-xs font-normal text-muted">
                            Current
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block text-sm leading-5 text-muted">
                        {option.description}
                      </span>
                    </span>
                  </span>
                </Radio>
              );
            })}
          </Radio.Group>
          <div className="mt-5 flex items-center justify-end gap-2">
            <Button
              disabled={isSwitching}
              onClick={() => setWorkspacePickerOpen(false)}
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              disabled={!selectedWorkspaceKey || isSwitching}
              loading={isSwitching}
              onClick={switchWorkspace}
            >
              {selectedWorkspaceKey === currentWorkspaceKey
                ? "Stay in this workspace"
                : "Switch workspace"}
            </Button>
          </div>
        </div>
      </Modal>
    </header>
  );
}
