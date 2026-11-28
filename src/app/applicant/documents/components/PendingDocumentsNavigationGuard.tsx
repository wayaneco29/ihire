"use client";

import { useCallback } from "react";
import { NavigationConfirmation } from "@/components/ui/NavigationConfirmation";
import { useAppShell } from "@/context/AppShellContext";
import { submitApplicantDocumentsForReview } from "../actions";

export function PendingDocumentsNavigationGuard({ pendingCount }: { pendingCount: number }) {
  const { setMobileNavOpen } = useAppShell();
  const closeMobileNavigation = useCallback(() => setMobileNavOpen(false), [setMobileNavOpen]);

  async function submit() {
    const result = await submitApplicantDocumentsForReview();
    if (!result.success) throw new Error(result.message);
  }

  return (
    <NavigationConfirmation
      enabled={pendingCount > 0}
      title="Unsubmitted documents"
      description={`You have ${pendingCount} unsubmitted document${pendingCount === 1 ? "" : "s"}. Submit them to the Document Reviewer before continuing to the next page.`}
      confirmLabel="Submit and continue"
      onConfirm={submit}
      onPrompt={closeMobileNavigation}
    />
  );
}
