"use client";

import { DatePicker } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";

export function ScheduleDateFilter({
  date,
  applicantNumber,
  applicationId,
}: {
  date: string;
  applicantNumber?: string;
  applicationId?: string;
}) {
  const router = useRouter();

  function updateDate(value: Dayjs | null) {
    if (!value) return;

    const params = new URLSearchParams({
      date: value.format("YYYY-MM-DD"),
    });
    if (applicantNumber) params.set("applicantNumber", applicantNumber);
    if (applicationId) params.set("applicationId", applicationId);

    router.push(`/evaluator/evaluation-schedules?${params}`, {
      scroll: false,
    });
  }

  return (
    <label className="block w-full sm:max-w-64">
      <span className="mb-1.5 block text-sm font-semibold text-ink">
        Assessment date
      </span>
      <DatePicker
        allowClear={false}
        aria-label="Filter scheduled applicants by date"
        className="w-full"
        format="MMMM DD, YYYY"
        inputReadOnly
        onChange={updateDate}
        readOnly
        value={dayjs(date)}
        disabledDate={(date) => dayjs().subtract(1, "day").isAfter(date)}
      />
    </label>
  );
}
