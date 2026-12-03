"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormCheckboxMatrix, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { formatExperienceMonths } from "@/utils/calculate-public-teaching-experience";
import { formatPositionLabel } from "@/utils/format-position-track";
import { isDocumentComplianceRejection } from "@/utils/application-resubmission";
import { applyToJob } from "../../actions";
import { applicationSchema, type ApplicationValues } from "../../schema";

type PositionApplication = {
  id: string;
  status: string;
  status_reason: string | null;
};

type PositionOption = {
  id: string;
  title: string;
  application_type: { name: string } | null;
  educationPoints: number | null;
  trainingPoints: number | null;
  experiencePoints: number | null;
  qualifyingExperienceMonths: number;
  experienceIncrementLevel: number;
  base_experience_increment_level: number | null;
  criteria: Array<{
    id: string;
    key: string;
    title: string;
    points: number;
    displayOrder: number;
  }>;
  application: PositionApplication | null;
};

export function ApplyButton({
  jobId,
  positions,
  schools,
  initialSchoolId = "",
  initialPositionIds = [],
}: {
  jobId: string;
  positions: PositionOption[];
  schools: Array<{ id: string; name: string; district: string }>;
  initialSchoolId?: string;
  initialPositionIds?: string[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ApplicationValues>({
    resolver: yupResolver(applicationSchema),
    defaultValues: { schoolId: initialSchoolId, positionIds: initialPositionIds },
  });
  const selectedSchoolId = useWatch({ control: form.control, name: "schoolId" });
  const selectedPositionIds = useWatch({
    control: form.control,
    name: "positionIds",
  }) ?? [];

  const columns = positions.map((position) => {
    const canResubmit = position.application
      ? isDocumentComplianceRejection(
          position.application.status,
          position.application.status_reason,
        )
      : false;

    const positionLabel = formatPositionLabel(
      position.title,
      position.application_type?.name ?? "",
    );

    return {
      value: position.id,
      disabled: Boolean(position.application && !canResubmit),
      label: positionLabel,
      meta: position.application ? (
        <div className="flex flex-wrap items-center gap-2">
          <WorkflowStatusTag status={position.application.status} />
          <span>
            {canResubmit
              ? "Select to resubmit"
              : "Already applied for this position"}
          </span>
        </div>
      ) : undefined,
    };
  });

  const criteriaByKey = new Map<
    string,
    PositionOption["criteria"][number]
  >();
  for (const position of positions) {
    for (const criterion of position.criteria) {
      if (!criteriaByKey.has(criterion.key)) {
        criteriaByKey.set(criterion.key, criterion);
      }
    }
  }
  const criteria = [...criteriaByKey.values()].sort(
    (first, second) => first.displayOrder - second.displayOrder,
  );
  const rows = criteria.map((criterion) => ({
    key: criterion.key,
    label: (
      <div>
        <span>{criterion.title}</span>
        {criterion.key === "EXPERIENCE" && positions[0] && (
          <span className="mt-1 block text-xs font-normal leading-5 text-muted">
            {formatExperienceMonths(positions[0].qualifyingExperienceMonths)}{" "}
            qualifying public teaching experience
          </span>
        )}
      </div>
    ),
    cells: positions.map((position) => {
      const positionCriterion = position.criteria.find(
        (item) => item.key === criterion.key,
      );
      if (!positionCriterion) {
        return (
          <span className="text-muted" key={`${position.id}-${criterion.key}`}>
            Not applicable
          </span>
        );
      }

      const applicantPoints: Record<string, number | null> = {
        EDUCATION: position.educationPoints,
        TRAINING: position.trainingPoints,
        EXPERIENCE: position.experiencePoints,
      };
      const points = applicantPoints[criterion.key] ?? null;

      return (
        <div key={`${position.id}-${criterion.key}`}>
          <span className="font-semibold tabular-nums text-ink">
            {points === null
              ? `Not previewed / ${positionCriterion.points.toFixed(2)}`
              : `${points.toFixed(2)} / ${positionCriterion.points.toFixed(2)}`}
          </span>
          {criterion.key === "EXPERIENCE" && (
            <span className="mt-1 block text-xs leading-5 text-muted">
              Level {position.experienceIncrementLevel}
              {position.base_experience_increment_level === null
                ? "; minimum not set"
                : `; minimum Level ${position.base_experience_increment_level}`}
            </span>
          )}
        </div>
      );
    }),
  }));

  async function submit(values: ApplicationValues) {
    setError(null);
    const result = await applyToJob(jobId, values);

    if (!result.success) {
      setError(result.message);
      return;
    }

    router.push(
      result.applicationIds.length === 1
        ? `/applicant/applications/${result.applicationIds[0]}`
        : "/applicant/applications",
    );
    router.refresh();
  }

  const selectedPositions = positions.filter((position) =>
    selectedPositionIds.includes(position.id),
  );
  const selectedResubmissions = selectedPositions.some(
    (position) =>
      position.application &&
      isDocumentComplianceRejection(
        position.application.status,
        position.application.status_reason,
      ),
  );
  const selectedNewPositions = selectedPositions.some(
    (position) => !position.application,
  );
  const submitLabel = selectedResubmissions
    ? selectedNewPositions
      ? "Submit selected positions"
      : "Resubmit selected positions"
    : "Apply to selected positions";

  return (
    <form className="w-full space-y-3" onSubmit={form.handleSubmit(submit)}>
      {schools.length === 0 && (
        <Alert
          message="The school directory is unavailable. Contact HR before submitting your application."
          showIcon
          type="error"
        />
      )}
      <FormSelect
        control={form.control}
        disabled={Boolean(initialSchoolId) || schools.length === 0}
        hint="The selected school will review this application. If it has no evaluator yet, HR will be notified and your application will remain queued."
        label="School applying to"
        name="schoolId"
        options={schools.map((school) => ({
          label: `${school.name} · ${school.district}`,
          value: school.id,
        }))}
        placeholder="Select a school"
        required
        showSearch
        optionFilterProp="label"
      />
      <FormCheckboxMatrix
        control={form.control}
        columns={columns}
        hint="Select one or more positions. Scores show estimated points out of the maximum; criteria that need evaluator review are marked not previewed."
        label="Positions applying for"
        name="positionIds"
        required
        rows={rows}
      />
      {error && <Alert message={error} showIcon type="error" />}
      <Button
        className="w-full sm:w-auto"
        disabled={selectedPositionIds.length === 0 || !selectedSchoolId || schools.length === 0}
        loading={form.formState.isSubmitting}
        type="submit"
        variant="filled"
      >
        {submitLabel}
      </Button>
    </form>
  );
}
