"use client";

import { yupResolver } from "@hookform/resolvers/yup";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import { FormSelect } from "@/components/form/FormSelect";

const jobPostingFilterSchema = yup.object({
  jobId: yup.string().required(),
});

type JobPostingFilterValues = yup.InferType<typeof jobPostingFilterSchema>;

type JobOption = {
  id: string;
  title: string;
};

export function JobPostingFilter({
  initialJobId = "",
  jobs,
}: {
  initialJobId?: string;
  jobs: JobOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const form = useForm<JobPostingFilterValues>({
    resolver: yupResolver(jobPostingFilterSchema),
    defaultValues: { jobId: initialJobId || "all" },
  });
  const { control, reset } = form;

  useEffect(() => {
    reset({ jobId: initialJobId || "all" });
  }, [initialJobId, reset]);

  function updateJobFilter(jobId: string) {
    const params = new URLSearchParams(window.location.search);
    if (jobId === "all") {
      params.delete("jobId");
    } else {
      params.set("jobId", jobId);
    }

    const query = params.toString();
    const href = `${window.location.pathname}${query ? `?${query}` : ""}`;
    startTransition(() => router.replace(href, { scroll: false }));
  }

  const options = [
    {
      value: "all",
      label: jobs.length ? "All jobs" : "No jobs assigned",
    },
    ...jobs.map((job) => ({ value: job.id, label: job.title })),
  ];

  return (
    <div className="flex h-full items-end rounded-lg border border-line bg-panel p-4">
      <div className="w-full">
        <FormSelect
          control={control}
          disabled={pending || jobs.length === 0}
          label="Filter by job"
          name="jobId"
          onValueChange={updateJobFilter}
          optionFilterProp="label"
          options={options}
          placeholder="Select a job posting"
          showSearch
        />
      </div>
    </div>
  );
}
