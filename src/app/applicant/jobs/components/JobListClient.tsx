"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Select } from "antd";
import { Button } from "@/components/ui/Button";
import {
  CalendarDaysIcon,
  CheckIcon,
  CheckCircleIcon,
  NoSymbolIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";
import { TableEmptyState } from "@/components/ui/TableEmptyState";
import { StatusTag } from "@/components/ui/StatusTag";
import { formatDate } from "@/utils/format-date";
import { cn } from "@/utils/cn";
import { isPostingOpenForApplications } from "@/utils/job-posting-status";

type StatusFilter = "OPEN" | "ALL";

export type JobListItem = {
  id: string;
  title: string;
  description: string;
  requirements: string | null;
  requirements_items: unknown;
  slots: number;
  deadline: string | null;
  status: string;
  applied: boolean;
  applicationCount: number;
};

function getDeadlineMessage(
  deadline: string | null,
  nowMs: number,
  acceptingApplications: boolean,
  expired: boolean,
) {
  if (expired) return "The application deadline has passed.";
  if (!acceptingApplications) {
    return "Closed to new applications.";
  }
  if (!deadline) return "No application deadline has been announced.";

  const daysRemaining = Math.ceil(
    (new Date(deadline).getTime() - nowMs) / (24 * 60 * 60 * 1000),
  );
  if (daysRemaining <= 0) return "Applications close today.";
  return `${daysRemaining} ${daysRemaining === 1 ? "day" : "days"} left to apply`;
}

export function JobListClient({
  jobs,
  nowMs,
}: {
  jobs: JobListItem[];
  nowMs: number;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      const acceptingApplications = isPostingOpenForApplications(job, nowMs);
      return statusFilter === "ALL" || acceptingApplications;
    });
  }, [jobs, nowMs, statusFilter]);

  return (
    <>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-xs text-muted" aria-live="polite">
          {filteredJobs.length} {filteredJobs.length === 1 ? "posting" : "postings"} found
        </p>
        <label className="flex items-center gap-2 text-xs font-medium text-muted">
          <span>Filter by status</span>
          <Select
            aria-label="Filter job postings by status"
            className="w-44"
            onChange={(value: StatusFilter) => setStatusFilter(value)}
            options={[
              { label: "All postings", value: "ALL" },
              { label: "Open postings", value: "OPEN" },
            ]}
            size="middle"
            value={statusFilter}
          />
        </label>
      </div>

      {filteredJobs.length ? (
        <ul className="mt-3 grid gap-4">
          {filteredJobs.map((job) => {
            const acceptingApplications = isPostingOpenForApplications(
              job,
              nowMs,
            );
            const expired = job.status === "OPEN" && !acceptingApplications;
            const deadlineMessage = getDeadlineMessage(
              job.deadline,
              nowMs,
              acceptingApplications,
              expired,
            );
            return (
              <li
                className="grid overflow-hidden rounded-lg border border-line bg-panel min-[960px]:grid-cols-[minmax(0,1.9fr)_minmax(16rem,1fr)]"
                key={job.id}
              >
                <article className="flex min-w-0 flex-col p-5 sm:p-7">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="break-words text-[22px] font-bold leading-snug tracking-[-0.01em] text-ink sm:text-2xl">
                      {job.title}
                    </h2>
                    <StatusTag
                      icon={acceptingApplications
                        ? <CheckCircleIcon aria-hidden="true" className="size-3 shrink-0" />
                        : <NoSymbolIcon aria-hidden="true" className="size-3 shrink-0" />}
                      className={cn("min-h-0 border-transparent px-2.5 py-0.5 text-[12px] font-medium", acceptingApplications
                        ? "bg-status-ok-bg text-status-ok-fg"
                        : "bg-panel-muted text-muted")}
                    >
                      {acceptingApplications ? "Open" : expired ? "Expired" : "Closed"}
                    </StatusTag>
                  </div>
                  <p className="mt-3 line-clamp-3 whitespace-pre-line text-sm leading-6 text-muted">
                    {job.description}
                  </p>
                  <dl className="mt-auto flex flex-wrap gap-x-8 gap-y-4 pt-9">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={cn("grid size-12 shrink-0 place-items-center rounded-md", acceptingApplications ? "bg-primary-light text-primary" : "bg-panel-muted text-muted-strong")}
                      >
                        <UserGroupIcon className="size-5" />
                      </span>
                      <div>
                        <dt className="text-xs text-muted">Hiring slots</dt>
                        <dd className="text-base font-semibold leading-tight text-ink">
                          {job.slots}
                        </dd>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={cn("grid size-12 shrink-0 place-items-center rounded-md", acceptingApplications ? "bg-primary-light text-primary" : "bg-panel-muted text-muted-strong")}
                      >
                        <CalendarDaysIcon className="size-5" />
                      </span>
                      <div>
                        <dt className="text-xs text-muted">
                          Application deadline
                        </dt>
                        <dd className="text-base font-semibold leading-tight text-ink">
                          {job.deadline
                            ? formatDate(job.deadline)
                            : "Not specified"}
                        </dd>
                      </div>
                    </div>
                  </dl>
                </article>
                <aside className={cn("flex flex-col items-start gap-3 border-t border-line p-5 sm:p-7 min-[960px]:border-t-0 min-[960px]:border-l", acceptingApplications ? "bg-primary-light" : "bg-panel-muted")}>
                  {job.applied ? (
                    <StatusTag icon={false} className="min-h-0 w-fit gap-1.5 border-transparent bg-status-info-bg px-2.5 py-0.5 text-[12px] text-status-info-fg">
                      <CheckIcon aria-hidden="true" className="size-3" />
                      {job.applicationCount} application
                      {job.applicationCount === 1 ? "" : "s"} submitted
                    </StatusTag>
                  ) : (
                    <p className="text-base font-semibold leading-6 text-ink">{deadlineMessage}</p>
                  )}
                  <p className="text-xs leading-5 text-muted">
                    {job.applied ? "Review your position applications for this posting." : "You have not applied yet."}
                  </p>
                  <div className="min-h-5 flex-1 min-[960px]:min-h-8" />
                  <Link
                    className={cn("inline-flex min-h-11 w-full items-center justify-center rounded-md border px-4 py-2.5 text-center text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", job.applied || !acceptingApplications ? "border-line-strong bg-panel text-ink hover:border-primary hover:text-primary" : "border-primary bg-primary text-on-primary hover:border-primary-dark hover:bg-primary-dark")}
                    href={`/applicant/jobs/${job.id}`}
                  >
                    {job.applied
                      ? "View positions and applications"
                      : acceptingApplications ? "Apply now" : "View posting"}
                  </Link>
                </aside>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 overflow-hidden rounded-lg border border-line bg-panel">
          <TableEmptyState
            action={statusFilter === "OPEN" ? (
              <Button
                className="!border-line-strong !text-ink hover:!bg-panel-muted"
                onClick={() => setStatusFilter("ALL")}
                type="button"
                variant="bordered"
              >
                Show all postings
              </Button>
            ) : undefined}
            description={
              statusFilter === "OPEN"
                ? "Check back later for new opportunities."
                : "Choose another status to see more postings."
            }
            title={
              statusFilter === "OPEN"
                ? "No open postings right now"
                : "No postings match this status"
            }
          />
        </div>
      )}
    </>
  );
}
