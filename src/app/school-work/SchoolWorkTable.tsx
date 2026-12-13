"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Input, Select } from "antd";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { TableEmptyRow } from "@/components/ui/TableEmptyState";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import type { PublicEnums } from "@/types/database-enums";
import { formatDate } from "@/utils/format-date";
import { normalizeApplicantNumber } from "@/utils/normalize-applicant-number";

type SchoolWorkApplication = {
  applicationId: string;
  applicantNumber: string;
  jobTitle: string;
  positionTitle: string | null;
  status: PublicEnums["application_status"];
  appliedAt: string;
};

export function SchoolWorkTable({
  applications,
  isHead,
}: Readonly<{
  applications: SchoolWorkApplication[];
  isHead: boolean;
}>) {
  const [applicantSearch, setApplicantSearch] = useState("");
  const [selectedPosition, setSelectedPosition] = useState<string | null>(null);
  const positionOptions = useMemo(
    () =>
      [
        ...new Set(
          applications.map(
            (application) =>
              application.positionTitle ?? "Position not recorded",
          ),
        ),
      ].sort((first, second) => first.localeCompare(second)),
    [applications],
  );
  const activePosition = positionOptions.includes(selectedPosition ?? "")
    ? selectedPosition!
    : positionOptions[0];
  const positionApplications = useMemo(
    () =>
      applications.filter(
        (application) =>
          (application.positionTitle ?? "Position not recorded") ===
          activePosition,
      ),
    [activePosition, applications],
  );
  const filteredApplications = useMemo(() => {
    const searchTerm = normalizeApplicantNumber(applicantSearch);
    if (!searchTerm) return positionApplications;

    return positionApplications.filter((application) =>
      normalizeApplicantNumber(application.applicantNumber).includes(
        searchTerm,
      ),
    );
  }, [applicantSearch, positionApplications]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid w-full gap-3 md:max-w-3xl md:grid-cols-2">
          <label className="min-w-0">
            <span className="mb-2 block text-sm font-medium text-ink">
              Search by applicant number
            </span>
            <Input
              addonBefore="APP-"
              allowClear
              aria-label="Search applicants by applicant number"
              className="rounded-md!"
              onChange={(event) => setApplicantSearch(event.target.value)}
              placeholder="Enter number"
              prefix={
                <MagnifyingGlassIcon
                  aria-hidden="true"
                  className="size-4 text-muted"
                />
              }
              value={applicantSearch}
            />
          </label>
          <div className="min-w-0">
            <span
              className="mb-2 block text-sm font-medium text-ink"
              id="school-position-filter-label"
            >
              Position
            </span>
            <Select
              aria-labelledby="school-position-filter-label"
              className="w-full"
              disabled={positionOptions.length === 0}
              onChange={(value: string) => setSelectedPosition(value)}
              options={positionOptions.map((position) => ({
                label: position,
                value: position,
              }))}
              placeholder="No assigned positions"
              value={activePosition}
            />
          </div>
        </div>
        <p aria-live="polite" className="pb-2 text-sm text-muted">
          Showing {filteredApplications.length} of {positionApplications.length}{" "}
          applicants
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table className="min-w-[860px] w-full divide-y divide-line-subtle text-left text-sm">
          <thead className="bg-panel-muted text-xs text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Applicant number</th>
              <th className="px-4 py-3 font-medium">Job posting</th>
              <th className="px-4 py-3 font-medium">Position</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Applied</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {filteredApplications.length === 0 ? (
              <TableEmptyRow
                colSpan={6}
                description={
                  applications.length === 0
                    ? isHead
                      ? "Applications will appear here when they are ready for your school to review."
                      : "Your School Head will assign applications to your review role when work is available."
                    : "Try another applicant number or clear the search to see all applicants for this position."
                }
                title={
                  applications.length === 0
                    ? "No applicants to review yet"
                    : "No applicants match this number"
                }
              />
            ) : (
              filteredApplications.map((application) => (
                <tr key={application.applicationId}>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">
                    {application.applicantNumber}
                  </td>
                  <td className="max-w-sm px-4 py-3 font-medium text-ink">
                    {application.jobTitle}
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {application.positionTitle ?? "Position not recorded"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <WorkflowStatusTag status={application.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">
                    {formatDate(application.appliedAt, "MMM D, YYYY")}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link
                      className="inline-flex min-h-10 items-center rounded-md border border-primary px-3 font-semibold text-primary hover:bg-primary-light"
                      href={`/school-work/applications/${application.applicationId}`}
                    >
                      Review
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
