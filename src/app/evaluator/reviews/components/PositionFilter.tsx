"use client";

import { Select } from "antd";
import { useRouter } from "next/navigation";
import {
  reviewQueueHref,
  type ReviewQueuePositionOption,
  type ReviewQueueStatus,
} from "../queue";

export function PositionFilter({
  jobId,
  options,
  selectedPositionId,
  selectedStatus,
}: {
  jobId: string;
  options: ReviewQueuePositionOption[];
  selectedPositionId?: string;
  selectedStatus?: ReviewQueueStatus;
}) {
  const router = useRouter();

  return (
    <label className="block w-full sm:max-w-72">
      <span className="mb-1.5 block text-sm font-semibold text-ink">
        Position
      </span>
      <Select
        aria-label="Choose position to review"
        className="w-full"
        onChange={(value: string) =>
          router.push(
            reviewQueueHref(jobId, 1, selectedStatus, value),
            { scroll: false },
          )
        }
        options={options.map(({ value, label: optionLabel }) => ({
          value,
          label: optionLabel,
        }))}
        placeholder="Choose a position"
        value={selectedPositionId}
      />
    </label>
  );
}
