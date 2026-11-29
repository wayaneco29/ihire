"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Select } from "antd";
import { Button } from "@/components/ui/Button";
import {
  CalendarDaysIcon,
  CheckIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";
import { TableEmptyState } from "@/components/ui/TableEmptyState";
import { StatusTag } from "@/components/ui/StatusTag";
import { formatDate } from "@/utils/format-date";
import { cn } from "@/utils/cn";
import { isPostingOpenForApplications } from "@/utils/job-posting-status";

type StatusFilter = "OPEN" | "CLOSED" | "EXPIRED" | "ALL";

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
      const expired = job.status === "OPEN" && !acceptingApplications;
      return (
        statusFilter === "ALL" ||
        (statusFilter === "OPEN" && acceptingApplications) ||
        (statusFilter === "CLOSED" && job.status === "CLOSED") ||
        (statusFilter === "EXPIRED" && expired)
      );
    });
  }, [jobs, nowMs, statusFilter]);

  return (
    <>
      <section aria-label="Filter job postings" className="mt-7 max-w-sm">
        <label className="block min-w-0">
          <span className="sr-only">Filter by posting status</span>
          <Select
            className="w-full"
            aria-label="Filter by posting status"
            options={[
              { label: "Open postings", value: "OPEN" },
              { label: "Closed postings", value: "CLOSED" },
              { label: "Expired postings", value: "EXPIRED" },
              { label: "All statuses", value: "ALL" },
            ]}
            onChange={(value: string) => {
              if (["OPEN", "CLOSED", "EXPIRED", "ALL"].includes(value)) {
                setStatusFilter(value as StatusFilter);
              }
            }}
            size="medium"
            value={statusFilter}
          />
        </label>
      </section>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {filteredJobs.length}{" "}
          {filteredJobs.length === 1 ? "posting" : "postings"} found
        </p>
        {filteredJobs.length > 0 && statusFilter !== "OPEN" && (
          <Button
            onClick={() => setStatusFilter("OPEN")}
            type="button"
            variant="ghost"
          >
            Show open postings
          </Button>
        )}
      </div>

      {filteredJobs.length ? (
        <ul className="mt-6 grid gap-6">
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
                className="grid overflow-hidden rounded-2xl border border-line bg-panel lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]"
                key={job.id}
              >
                <article className="flex min-w-0 flex-col p-6 sm:p-8 xl:p-10">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="break-words text-2xl font-semibold tracking-tight text-ink xl:text-3xl">
                      {job.title}
                    </h2>
                    <StatusTag
                      className={
                        acceptingApplications
                          ? "gap-2 border-primary/10 bg-primary-light px-3 text-primary"
                          : "gap-2 border-line-strong bg-panel-muted px-3 text-muted"
                      }
                    >
                      <span
                        aria-hidden="true"
                        className={
                          acceptingApplications
                            ? "size-2 rounded-full bg-primary"
                            : "size-2 rounded-full bg-muted"
                        }
                      />
                      {acceptingApplications
                        ? "Open"
                        : expired
                          ? "Expired"
                          : "Closed"}
                    </StatusTag>
                  </div>
                  <p className="mt-4 line-clamp-3 whitespace-pre-line text-base leading-7 text-muted">
                    {job.description}
                  </p>
                  <dl className="mt-auto flex flex-wrap gap-x-10 gap-y-5 pt-7">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={cn("grid size-14 shrink-0 place-items-center rounded-xl", acceptingApplications ? "bg-primary-light text-primary" : "bg-panel-muted text-muted-strong")}
                      >
                        <UserGroupIcon className="size-6" />
                      </span>
                      <div>
                        <dt className="text-sm text-muted">Hiring slots</dt>
                        <dd className="mt-0.5 text-lg font-semibold leading-tight text-ink">
                          {job.slots}
                        </dd>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={cn("grid size-14 shrink-0 place-items-center rounded-xl", acceptingApplications ? "bg-primary-light text-primary" : "bg-panel-muted text-muted-strong")}
                      >
                        <CalendarDaysIcon className="size-6" />
                      </span>
                      <div>
                        <dt className="text-sm text-muted">
                          Application deadline
                        </dt>
                        <dd className="mt-0.5 text-lg font-semibold leading-tight text-ink">
                          {job.deadline
                            ? formatDate(job.deadline)
                            : "Not specified"}
                        </dd>
                      </div>
                    </div>
                  </dl>
                </article>
                <aside className={cn("flex flex-col items-start gap-3 border-t border-line p-6 sm:p-8 lg:border-t-0 lg:border-l xl:p-10", acceptingApplications ? "bg-primary-light" : "bg-panel-muted")}>
                  {job.applied ? (
                    <StatusTag className="w-fit gap-2 rounded-full border-transparent bg-primary/10 px-3 text-primary">
                      <CheckIcon aria-hidden="true" className="size-4" />
                      {job.applicationCount} application
                      {job.applicationCount === 1 ? "" : "s"} submitted
                    </StatusTag>
                  ) : (
                    <p className="text-lg font-semibold leading-7 text-ink">{deadlineMessage}</p>
                  )}
                  <p className="text-base leading-7 text-muted">
                    {job.applied ? "Review your position applications for this posting." : "You have not applied yet."}
                  </p>
                  <div className="min-h-6 flex-1 lg:min-h-10" />
                  <Link
                    className={cn("inline-flex min-h-14 w-full items-center justify-center rounded-xl border-2 border-primary px-4 py-3 text-center text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", job.applied || !acceptingApplications ? "text-primary hover:bg-primary/10" : "bg-primary text-on-primary hover:border-primary-dark hover:bg-primary-dark")}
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
        <div className="mt-4 overflow-hidden rounded-xl border border-line bg-panel">
          <TableEmptyState
            action={statusFilter !== "OPEN" ? (
              <Button
                className="!border-line-strong !text-ink hover:!bg-panel-muted"
                onClick={() => setStatusFilter("OPEN")}
                type="button"
                variant="bordered"
              >
                Show open postings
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
