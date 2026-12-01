"use client";

import { useContext, useState } from "react";
import { PdsNextSectionContext } from "./PdsForm";
import { Button } from "@/components/ui/Button";
import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

type Props = {
  isFirstStep: boolean;
  isSubmitting: boolean;
  onBack: () => void | Promise<void>;
  submitDisabled?: boolean;
  status?: string;
  submitLabel?: string;
  submitMessage?: string | null;
  leading?: ReactNode;
};

export function PdsStepFooter({
  isFirstStep,
  isSubmitting,
  onBack,
  submitDisabled = false,
  status,
  submitLabel = "Save and continue",
  submitMessage,
  leading,
}: Props) {
  const [isGoingBack, setIsGoingBack] = useState(false);
  const nextSection = useContext(PdsNextSectionContext);

  async function handleBack() {
    setIsGoingBack(true);
    try {
      await onBack();
    } finally {
      setIsGoingBack(false);
    }
  }

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 mt-0 border-t border-line bg-panel/95 shadow-none backdrop-blur lg:left-sidebar">
      <div className="mx-auto w-full max-w-workspace">
        {submitMessage && (
          <p className="px-3 pt-2 text-sm text-danger sm:px-6 lg:px-10" role="alert">
            {submitMessage}
          </p>
        )}
        <div
          className={cn(
            "flex w-full",
            leading
              ? "flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              : "items-center justify-between gap-2 px-3 py-2 sm:gap-4 sm:px-6",
            "lg:px-10",
          )}
        >
          <div
            className={cn(
              "min-w-0 flex-1",
              leading
                ? "flex flex-col items-start gap-1"
                : "flex items-center",
            )}
          >
            {leading}
            {status && (
              <p aria-live="polite" className="min-w-0 text-xs leading-tight text-muted">
                {status}
                {nextSection && <> Next: {nextSection}</>}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
            {!isFirstStep && (
              <Button
                disabled={isSubmitting || isGoingBack}
                loading={isGoingBack}
                onClick={handleBack}
                className="rounded-full! border-primary! px-3 text-primary! sm:px-5"
                variant="bordered"
              >
                Back
              </Button>
            )}
            <Button
              className="whitespace-nowrap rounded-full! px-4 sm:px-6"
              disabled={isSubmitting || submitDisabled}
              type="submit"
              loading={isSubmitting}
              variant="filled"
            >
              {submitLabel}
            </Button>
          </div>
        </div>
      </div>
    </footer>
  );
}
