import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ApplicantPdsNavigationGuard } from "./components/ApplicantPdsNavigationGuard";

export default function ApplicantLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <AppShell>
      <ApplicantPdsNavigationGuard>{children}</ApplicantPdsNavigationGuard>
    </AppShell>
  );
}
