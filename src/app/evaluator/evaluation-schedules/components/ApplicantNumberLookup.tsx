"use client";

import { yupResolver } from "@hookform/resolvers/yup";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { FormInput } from "@/components/form/FormInput";
import { Button } from "@/components/ui/Button";
import {
  applicantNumberLookupSchema,
  type ApplicantNumberLookupValues,
} from "../schema";

export function ApplicantNumberLookup({
  initialApplicantNumber = "",
  searchPath = "/evaluator/evaluation-schedules",
  preserveJobFilter = false,
}: {
  initialApplicantNumber?: string;
  searchPath?: string;
  preserveJobFilter?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const form = useForm<ApplicantNumberLookupValues>({
    resolver: yupResolver(applicantNumberLookupSchema),
    defaultValues: { applicantNumber: initialApplicantNumber },
  });

  function submit(values: ApplicantNumberLookupValues) {
    const params = new URLSearchParams();
    const currentJobId = preserveJobFilter
      ? new URLSearchParams(window.location.search).get("jobId")
      : null;
    if (currentJobId) params.set("jobId", currentJobId);
    params.set("applicantNumber", values.applicantNumber);
    const query = params.toString();
    startTransition(() => {
      router.push(`${searchPath}?${query}`);
    });
  }

  return (
    <form
      className="flex h-full flex-wrap items-end gap-3 rounded-lg border border-line bg-panel p-4"
      onSubmit={form.handleSubmit(submit)}
    >
      <div className="min-w-60 flex-1">
        <FormInput
          control={form.control}
          label="Find applicant by ID"
          name="applicantNumber"
          placeholder="e.g. APP-0001"
          required
          size="medium"
        />
      </div>
      <Button disabled={pending} type="submit" variant="filled">
        {pending ? "Searching…" : "Find applicant"}
      </Button>
    </form>
  );
}
