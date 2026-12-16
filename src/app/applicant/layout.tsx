import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ApplicantPdsNavigationGuard } from "./components/ApplicantPdsNavigationGuard";
import { ApplicantWorkspaceRefresh } from "./components/ApplicantWorkspaceRefresh";

export default function ApplicantLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <AppShell>
      <ApplicantWorkspaceRefresh />
      <ApplicantPdsNavigationGuard>{children}</ApplicantPdsNavigationGuard>
    </AppShell>
  );
}
