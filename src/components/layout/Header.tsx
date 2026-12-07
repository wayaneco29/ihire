"use client";

import { Bars3Icon } from "@heroicons/react/24/outline";
import { Select } from "antd";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useAppShell } from "@/context/AppShellContext";
import { useAuth } from "@/context/AuthContext";
import { ROLE_LABELS } from "@/constants/roles";
import { ROLE_HOME, roleForPathname } from "@/lib/auth/role-routing";
import { NotificationBell } from "./NotificationBell";
import { ThemeSwitcher } from "./ThemeSwitcher";

export function Header() {
  const { mobileNavOpen, setMobileNavOpen, mobileHeaderContent } = useAppShell();
  const { user, role, roles, loading } = useAuth();
  const pathname = usePathname();
  const routeRole = roleForPathname(pathname);
  const activeRole = routeRole && roles.includes(routeRole) ? routeRole : role;
  const workspaceRoles = roles.filter(
    (availableRole) => availableRole !== "DEPED_EMPLOYEE" || !roles.includes("APPLICANT"),
  );
  const isPdsPage = pathname === "/applicant/pds";
  const mobileTitle = isPdsPage
    ? mobileHeaderContent?.title ?? "Personal Data Sheet"
    : "Recruitment portal";
  const mobileSubtitle = isPdsPage
    ? mobileHeaderContent?.subtitle ?? (activeRole ? ROLE_LABELS[activeRole] : "Applicant")
    : loading
      ? "Loading your account…"
      : activeRole
        ? ROLE_LABELS[activeRole]
        : "Division of Southern Leyte";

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
                  ? "Loading your account…"
                  : activeRole
                    ? ROLE_LABELS[activeRole]
                    : "Division of Southern Leyte"}
              </span>
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {workspaceRoles.length > 1 && activeRole && (
            <Select
              aria-label="Switch workspace"
              className="w-36 sm:w-48"
              onChange={(nextRole: (typeof roles)[number]) =>
                window.location.assign(ROLE_HOME[nextRole])
              }
              options={workspaceRoles.map((availableRole) => ({
                label: ROLE_LABELS[availableRole],
                value: availableRole,
              }))}
              size="middle"
              value={workspaceRoles.includes(activeRole) ? activeRole : "APPLICANT"}
            />
          )}
          <ThemeSwitcher />
          {user && <NotificationBell />}
        </div>
      </div>
    </header>
  );
}
