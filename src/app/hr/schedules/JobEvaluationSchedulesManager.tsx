"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { message } from "antd";
import { useForm } from "react-hook-form";
import { FormDatePicker } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import {
  formatPhilippineDateTime,
  formatPhilippineDateTimeInput,
} from "@/utils/philippine-time";
import {
  clearJobEvaluationSchedule,
  saveJobEvaluationSchedule,
} from "./actions";
import {
  jobEvaluationScheduleSchema,
  type JobEvaluationScheduleValues,
} from "./schema";
import type { PostingSchedule } from "./types";

function JobScheduleEditor({ posting }: { posting: PostingSchedule }) {
  const router = useRouter();
  const [isClearing, setIsClearing] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<JobEvaluationScheduleValues>({
    resolver: yupResolver(jobEvaluationScheduleSchema),
    defaultValues: {
      scheduledAt: formatPhilippineDateTimeInput(
        posting.evaluation_scheduled_at,
      ),
    },
  });

  useEffect(() => {
    reset({
      scheduledAt: formatPhilippineDateTimeInput(
        posting.evaluation_scheduled_at,
      ),
    });
  }, [posting.evaluation_scheduled_at, reset]);

  const saveSchedule = handleSubmit(async (values) => {
    const result = await saveJobEvaluationSchedule(posting.id, values);
    if (!result.success) {
      messageApi.error(result.message);
      return;
    }
    messageApi.success(result.message);
    router.refresh();
  });

  const clearSchedule = async () => {
    setIsClearing(true);
    try {
      const result = await clearJobEvaluationSchedule(posting.id);
      if (!result.success) {
        messageApi.error(result.message);
        return;
      }
      messageApi.success(result.message);
      router.refresh();
    } catch {
      messageApi.error(
        "The job evaluation schedule could not be cleared. Refresh and try again.",
      );
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <article className="rounded-lg border border-line bg-panel p-5 sm:p-6">
      {contextHolder}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle pb-4">
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">{posting.title}</h2>
          <p className="mt-1 text-xs text-muted">
            Every school evaluating this posting will follow its schedule.
          </p>
        </div>
        <WorkflowStatusTag status={posting.status} />
      </div>

      {posting.evaluation_scheduled_at ? (
        <div className="mt-4 rounded-md border border-primary/20 bg-primary-light/40 p-3">
          <p className="text-xs font-medium text-muted">
            Current evaluation start
          </p>
          <time
            className="mt-1 block text-sm font-semibold text-ink"
            dateTime={posting.evaluation_scheduled_at}
          >
            {formatPhilippineDateTime(posting.evaluation_scheduled_at)}
          </time>
        </div>
      ) : (
        <p className="mt-4 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-ink">
          No evaluation start is set. Evaluators can view applications for this
          posting but cannot submit evaluation actions.
        </p>
      )}

      <form className="mt-4 space-y-4" onSubmit={saveSchedule}>
        <FormDatePicker
          control={control}
          format="MMMM DD, YYYY"
          hint="Use Philippine time. This schedule applies to all schools for this job."
          label={
            posting.evaluation_scheduled_at
              ? "Change evaluation start"
              : "Evaluation start date and time"
          }
          name="scheduledAt"
          placeholder="Select a date and time"
          required
          valueFormat="YYYY-MM-DD"
        />
        <div className="flex flex-wrap gap-3">
          <Button disabled={isClearing} loading={isSubmitting} type="submit">
            Save schedule
          </Button>
          {posting.evaluation_scheduled_at && (
            <Button
              className="text-danger"
              disabled={isSubmitting}
              loading={isClearing}
              onClick={clearSchedule}
              type="button"
              variant="bordered"
            >
              Clear schedule
            </Button>
          )}
        </div>
      </form>
    </article>
  );
}

export function JobEvaluationSchedulesManager({
  postings,
}: {
  postings: PostingSchedule[];
}) {
  if (!postings.length) {
    return (
      <EmptyState
        description="Create a job posting before setting its evaluation schedule."
        title="No job postings yet"
      />
    );
  }

  return (
    <section
      aria-label="Job posting evaluation schedules"
      className="grid gap-4"
    >
      {postings.map((posting) => (
        <JobScheduleEditor key={posting.id} posting={posting} />
      ))}
    </section>
  );
}
