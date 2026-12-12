"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormSelect } from "@/components/form";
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
    defaultValues: {
      schoolId: initialSchoolId,
      positionIds: initialPositionIds,
    },
  });
  const selectedSchoolId = useWatch({
    control: form.control,
    name: "schoolId",
  });
  const selectedPositionIds =
    useWatch({
      control: form.control,
      name: "positionIds",
    }) ?? [];

  console.log(positions);
  const positionOptions = positions.map((position) => {
    const canResubmit = position.application
      ? isDocumentComplianceRejection(
          position.application.status,
          position.application.status_reason,
        )
      : false;

    const positionLabel = position.title;
    const applicationLabel = position.application
      ? canResubmit
        ? "Select to resubmit"
        : "Already applied"
      : null;

    return {
      value: position.id,
      disabled: Boolean(position.application && !canResubmit),
      label: applicationLabel
        ? `${positionLabel} — ${applicationLabel}`
        : positionLabel,
    };
  });

  const criteriaByKey = new Map<string, PositionOption["criteria"][number]>();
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
      <FormSelect
        control={form.control}
        hint="Choose one or more positions. Their estimated scores will appear below."
        label="Positions applying for"
        maxTagCount="responsive"
        mode="multiple"
        name="positionIds"
        optionFilterProp="label"
        options={positionOptions}
        placeholder="Select positions"
        required
        showSearch
      />
      {selectedPositions.length > 0 ? (
        <section aria-label="Estimated score breakdown" className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Estimated scores</h3>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table
              className={`w-full table-fixed text-left text-sm ${
                selectedPositions.length > 1 ? "min-w-[38rem]" : "min-w-[20rem]"
              }`}
            >
              <caption className="sr-only">
                Estimated points by scoring criterion for the selected
                positions.
              </caption>
              <thead>
                <tr>
                  <th
                    className="w-36 border-b border-line bg-panel-muted px-3 py-3 align-top font-semibold text-ink"
                    scope="col"
                  >
                    Scoring criterion
                  </th>
                  {selectedPositions.map((position) => (
                    <th
                      className="border-b border-l border-line bg-panel-muted px-3 py-3 align-top font-semibold text-ink"
                      key={position.id}
                      scope="col"
                    >
                      <span className="block leading-5">
                        {formatPositionLabel(
                          position.title,
                          position.application_type?.name ?? "",
                        )}
                      </span>
                      {position.application && (
                        <WorkflowStatusTag
                          status={position.application.status}
                        />
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {criteria.map((criterion) => (
                  <tr key={criterion.key}>
                    <th
                      className="border-b border-line-subtle bg-panel px-3 py-3 align-top font-medium text-ink"
                      scope="row"
                    >
                      {criterion.title}
                    </th>
                    {selectedPositions.map((position) => {
                      const positionCriterion = position.criteria.find(
                        (item) => item.key === criterion.key,
                      );
                      if (!positionCriterion) {
                        return (
                          <td
                            className="border-b border-l border-line-subtle px-3 py-3 align-top text-muted"
                            key={position.id}
                          >
                            Not applicable
                          </td>
                        );
                      }

                      const applicantPoints: Record<string, number | null> = {
                        EDUCATION: position.educationPoints,
                        TRAINING: position.trainingPoints,
                        EXPERIENCE: position.experiencePoints,
                      };
                      const points = applicantPoints[criterion.key] ?? null;

                      return (
                        <td
                          className="border-b border-l border-line-subtle px-3 py-3 align-top"
                          key={position.id}
                        >
                          <span className="font-semibold tabular-nums text-ink">
                            {points === null
                              ? `Pending / ${positionCriterion.points.toFixed(2)}`
                              : `${points.toFixed(2)} / ${positionCriterion.points.toFixed(2)}`}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-3 py-4 text-sm text-muted">
          Select a position to preview its estimated scores.
        </p>
      )}
      {error && <Alert message={error} showIcon type="error" />}
      <Button
        className="w-full sm:w-auto"
        disabled={
          selectedPositionIds.length === 0 ||
          !selectedSchoolId ||
          schools.length === 0
        }
        loading={form.formState.isSubmitting}
        type="submit"
        variant="filled"
      >
        {submitLabel}
      </Button>
    </form>
  );
}
