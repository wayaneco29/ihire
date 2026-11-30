"use client";

import { XCircleIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";

export default function AppError({
  retry,
}: {
  error: Error;
  retry: () => void;
}) {
  return (
    <section
      aria-labelledby="app-error-title"
      className="mx-auto mt-8 max-w-xl rounded-lg border border-line bg-panel p-6 text-left sm:p-8"
      role="alert"
    >
      <XCircleIcon aria-hidden="true" className="mb-4 size-6 text-danger" />
      <h1 className="text-xl font-semibold text-ink" id="app-error-title">
        This page could not be loaded
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        Your information is still saved. Try loading the page again.
      </p>
      <Button className="mt-5" onClick={retry} variant="filled">
        Try again
      </Button>
    </section>
  );
}
