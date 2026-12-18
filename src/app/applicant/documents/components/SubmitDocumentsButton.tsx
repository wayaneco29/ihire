"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { message } from "antd";
import { Button } from "@/components/ui/Button";
import { submitApplicantDocumentsForReview } from "../actions";

export function SubmitDocumentsButton({
  pendingCount,
}: {
  pendingCount: number;
}) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      try {
        const result = await submitApplicantDocumentsForReview();
        void messageApi.open({ key: "submit-documents", type: result.success ? "success" : "error", content: result.message, duration: 5 });
        if (result.success) router.refresh();
      } catch {
        void messageApi.error({ key: "submit-documents", content: "Documents could not be submitted. Please try again.", duration: 5 });
      }
    });
  }

  return (
    <>
      {contextHolder}
      {pendingCount > 0 && <div aria-busy={pending} className="mt-5 rounded-xl border border-primary/20 bg-primary-light/40 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
      <div>
        <h2 className="text-sm font-semibold text-ink">
          {pendingCount} {pendingCount === 1 ? "file is" : "files are"} ready for review
        </h2>
        <p className="mt-1 text-sm text-muted">
          Send your uploads now to start verification. Otherwise, pending files
          are sent automatically at midnight Philippine time.
        </p>
      </div>
      <Button
        className="mt-3 shrink-0 sm:mt-0"
        disabled={pending}
        loading={pending}
        onClick={submit}
        type="button"
        variant="filled"
      >
        {pending ? "Submitting…" : "Submit all for review"}
      </Button>
    </div>}
    </>
  );
}
