"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { message, Modal } from "antd";
import { useForm } from "react-hook-form";
import { FormDatePicker } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatStatusLabel } from "@/utils/format-status-label";
import {
  formatPhilippineDateTime,
  formatPhilippineDateInput,
  philippineToday,
} from "@/utils/philippine-time";
import { formatTimeUntil } from "@/utils/format-countdown";
import {
  clearJobEvaluationSchedule,
  saveJobEvaluationSchedule,
} from "./actions";
import {
  jobEvaluationScheduleSchema,
  type JobEvaluationScheduleValues,
} from "./schema";
import type { PostingSchedule } from "./types";

function PostingStatus({ status }: { status: string }) {
  const isOpen = status === "OPEN";
  const isClosed = status === "CLOSED";

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${
        isOpen
          ? "bg-status-ok-bg text-status-ok-fg"
          : isClosed
            ? "bg-status-warn-bg text-status-warn-fg"
            : "bg-panel-muted text-muted"
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${
          isOpen
            ? "bg-status-ok-fg"
            : isClosed
              ? "bg-status-warn-fg"
              : "bg-muted"
        }`}
      />
      {formatStatusLabel(status)}
    </span>
  );
}

function JobScheduleEditor({
  posting,
  now,
  schoolCount,
}: {
  posting: PostingSchedule;
  now: number;
  schoolCount: number;
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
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
      scheduledAt: formatPhilippineDateInput(posting.evaluation_scheduled_at),
    },
  });
  const busy = isSubmitting || isClearing;

  useEffect(() => {
    reset({
      scheduledAt: formatPhilippineDateInput(posting.evaluation_scheduled_at),
    });
  }, [posting.evaluation_scheduled_at, reset]);

  const openScheduleModal = () => {
    reset({
      scheduledAt: formatPhilippineDateInput(posting.evaluation_scheduled_at),
    });
    setModalOpen(true);
  };

  const closeScheduleModal = () => {
    if (!busy) setModalOpen(false);
  };

  const saveSchedule = handleSubmit(async (values) => {
    try {
      const result = await saveJobEvaluationSchedule(posting.id, values);
      if (!result.success) {
        messageApi.error(result.message);
        return;
      }
      setModalOpen(false);
      messageApi.success(result.message);
      router.refresh();
    } catch {
      messageApi.error(
        "The job evaluation schedule could not be saved. Refresh and try again.",
      );
    }
  });

  const removeSchedule = async () => {
    setIsClearing(true);
    try {
      const result = await clearJobEvaluationSchedule(posting.id);
      if (!result.success) {
        messageApi.error(result.message);
        return;
      }
      setModalOpen(false);
      messageApi.success(result.message);
      router.refresh();
    } catch {
      messageApi.error(
        "The job evaluation schedule could not be removed. Refresh and try again.",
      );
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <article className="rounded-lg border border-line bg-panel p-5 sm:p-6">
      {contextHolder}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="pt-1 font-semibold text-ink">{posting.title}</h2>
        <PostingStatus status={posting.status} />
      </div>
      <p className="mt-1 text-sm text-muted">
        Every school evaluating this posting follows this schedule.
      </p>

      {posting.evaluation_scheduled_at ? (
        <section
          aria-label={`Evaluation schedule for ${posting.title}`}
          className="mt-5 flex flex-col gap-4 rounded-lg border border-status-ok-fg/20 bg-status-ok-bg p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div>
            <p className="text-xs font-medium text-muted">Evaluation starts</p>
            <time
              className="mt-1 block text-lg font-semibold text-ink"
              dateTime={posting.evaluation_scheduled_at}
            >
              {formatPhilippineDateTime(posting.evaluation_scheduled_at)}
            </time>
            <p className="mt-1 text-sm font-medium text-status-ok-fg">
              {formatTimeUntil(posting.evaluation_scheduled_at, now)}
            </p>
          </div>
          <Button onClick={openScheduleModal} variant="bordered">
            Change schedule
          </Button>
        </section>
      ) : (
        <section
          aria-label={`Evaluation schedule for ${posting.title}`}
          className="mt-5 flex flex-col gap-4 rounded-lg border border-line-subtle bg-panel-muted p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div>
            <p className="text-xs font-medium text-muted">Evaluation starts</p>
            <p className="mt-1 font-semibold text-ink">No schedule set</p>
            <p className="mt-1 text-sm text-muted">
              Evaluators can view applications but cannot submit evaluation
              actions yet.
            </p>
          </div>
          <Button onClick={openScheduleModal} variant="bordered">
            Set schedule
          </Button>
        </section>
      )}

      <p className="mt-4 text-sm text-muted">
        {schoolCount > 0
          ? `Applies to all ${schoolCount} schools.`
          : "Applies to every school evaluating this posting."}{" "}
        Dates use Philippine time (UTC+8).
      </p>

      <Modal
        centered
        closable={!busy}
        destroyOnHidden
        footer={null}
        keyboard={!busy}
        maskClosable={!busy}
        onCancel={closeScheduleModal}
        open={modalOpen}
        title={
          posting.evaluation_scheduled_at
            ? "Change evaluation schedule"
            : "Set evaluation schedule"
        }
      >
        <p className="mb-5 text-sm leading-6 text-muted">
          This date applies to every school evaluating {posting.title}. The
          evaluation starts at 12:00 AM Philippine time on the selected date.
        </p>
        <form className="space-y-5" onSubmit={saveSchedule}>
          <FormDatePicker
            control={control}
            format="MMMM DD, YYYY"
            label="Evaluation start date"
            name="scheduledAt"
            required
            valueFormat="YYYY-MM-DD"
            disabledDate={(date) =>
              date.format("YYYY-MM-DD") <= philippineToday()
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
            {posting.evaluation_scheduled_at ? (
              <Button
                className="px-2 text-sm"
                disabled={busy}
                loading={isClearing}
                onClick={removeSchedule}
                type="button"
                variant="danger"
              >
                Remove schedule
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-3">
              <Button
                disabled={busy}
                onClick={closeScheduleModal}
                variant="bordered"
              >
                Cancel
              </Button>
              <Button
                disabled={isClearing}
                loading={isSubmitting}
                type="submit"
              >
                Save schedule
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </article>
  );
}

export function JobEvaluationSchedulesManager({
  postings,
  schoolCount,
  initialNow,
}: {
  postings: PostingSchedule[];
  schoolCount: number;
  initialNow: number;
}) {
  const [now, setNow] = useState(initialNow);
  const hasScheduledPosting = postings.some(
    (posting) => posting.evaluation_scheduled_at !== null,
  );

  useEffect(() => {
    if (!hasScheduledPosting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [hasScheduledPosting]);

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
        <JobScheduleEditor
          key={posting.id}
          now={now}
          posting={posting}
          schoolCount={schoolCount}
        />
      ))}
    </section>
  );
}
