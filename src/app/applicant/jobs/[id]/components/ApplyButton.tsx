"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Modal } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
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
  qualificationNotes: string | null;
  requirementsConfigured: boolean;
  requiredDocuments: Array<{ id: string; name: string; ready: boolean }>;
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
  pdsVersion,
  documentReadiness,
  positions,
  schools,
  initialSchoolId = "",
  initialPositionIds = [],
}: {
  jobId: string;
  pdsVersion: { id: string; version: number } | null;
  documentReadiness: { status: string; required_document_count: number; verified_required_count: number };
  positions: PositionOption[];
  schools: Array<{ id: string; name: string; district: string }>;
  initialSchoolId?: string;
  initialPositionIds?: string[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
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
  const isNonTeaching = positions.length > 0 && positions.every(
    (position) => position.application_type?.name === "non-teaching",
  );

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
    let result;
    try {
      result = await applyToJob(jobId, values, pdsVersion?.id);
    } catch {
      setError("Your application could not be submitted. Please try again.");
      return;
    }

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
  const missingRequirements = selectedPositions.flatMap((position) => [
    ...(!position.requirementsConfigured ? [`${position.title}: requirements unavailable`] : []),
    ...position.requiredDocuments.filter((document) => !document.ready).map((document) => `${position.title}: ${document.name}`),
  ]);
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
    <form className="w-full space-y-3" onSubmit={form.handleSubmit(() => { setError(null); setReviewOpen(true); })}>
      {!isNonTeaching && schools.length === 0 && (
        <Alert
          message="The school directory is unavailable. Contact HR before submitting your application."
          showIcon
          type="error"
        />
      )}
      {!isNonTeaching && <FormSelect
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
      />}
      {isNonTeaching && <p className="rounded-lg border border-line bg-panel-muted p-3 text-sm">Assessment destination: Division Office. School selection is not required.</p>}
      <FormSelect
        control={form.control}
        hint={isNonTeaching ? "Choose one or more positions. Each has its own requirements and assessment." : "Choose one or more positions. Their estimated scores will appear below."}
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
      {isNonTeaching && selectedPositions.length > 0 && <section className="rounded-lg border border-line bg-panel-muted p-4 text-sm" aria-label="Selected position requirements">
        <h3 className="font-semibold text-ink">Requirements for selected positions</h3>
        <ul className="mt-2 space-y-3">{selectedPositions.map((position) => <li key={position.id}>
          <p className="font-semibold text-ink">{position.title}</p>
          <p className="mt-1 whitespace-pre-wrap text-muted">{position.qualificationNotes ?? "Requirements unavailable. Contact HR."}</p>
          {position.requiredDocuments.length > 0 && <ul className="mt-1 list-disc pl-5">{position.requiredDocuments.map((document) => <li key={document.id}>{document.name}: {document.ready ? "Ready" : "Upload and submit for review"}</li>)}</ul>}
        </li>)}</ul>
        {missingRequirements.length > 0 && <><p className="mt-3 text-warning">Complete these requirements before applying: {missingRequirements.join("; ")}.</p><a className="mt-2 inline-block font-semibold text-primary underline" href="/applicant/documents">Go to documents</a></>}
      </section>}
      {!isNonTeaching && selectedPositions.length > 0 ? (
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
      ) : !isNonTeaching ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-4 text-sm text-muted">
          Select a position to preview its estimated scores.
        </p>
      ) : null}
      {error && <Alert message={error} showIcon type="error" />}
      <Button
        className="w-full sm:w-auto"
        disabled={
          selectedPositionIds.length === 0 || missingRequirements.length > 0 ||
          (!isNonTeaching && (!selectedSchoolId || schools.length === 0))
        }
        loading={form.formState.isSubmitting}
        type="submit"
        variant="filled"
      >
        Review application
      </Button>
      <Modal title="Confirm your application" open={reviewOpen} width={640}
        onCancel={() => { if (!form.formState.isSubmitting) setReviewOpen(false); }}
        closable={!form.formState.isSubmitting} keyboard={!form.formState.isSubmitting}
        mask={{ closable: !form.formState.isSubmitting }}
        footer={<div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="bordered" disabled={form.formState.isSubmitting} onClick={() => setReviewOpen(false)}>Back to editing</Button>
          <Button type="button" variant="filled" loading={form.formState.isSubmitting} disabled={form.formState.isSubmitting || !pdsVersion}
            onClick={() => { void form.handleSubmit(submit)(); }}>{submitLabel}</Button>
        </div>}>
        <p className="mb-4 text-sm leading-6 text-muted">Check the destination and positions before submitting. Each selected position has its own application and review status.</p>
        <dl className="space-y-4 rounded-lg bg-panel-muted p-4 text-sm">
          <div><dt className="text-muted">Assessment destination</dt><dd className="mt-1 font-semibold text-ink">{isNonTeaching ? "Division Office" : schools.find((school) => school.id === selectedSchoolId)?.name ?? "School unavailable"}</dd></div>
          <div><dt className="text-muted">Positions</dt><dd><ul className="mt-1 list-disc space-y-1 pl-5">{selectedPositions.map((position) => <li key={position.id}>{formatPositionLabel(position.title, position.application_type?.name ?? "")}{position.application ? " (resubmission)" : ""}</li>)}</ul></dd></div>
          <div><dt className="text-muted">Submitted Personal Data Sheet</dt><dd className="mt-1 font-semibold">{pdsVersion ? `Version ${pdsVersion.version}` : "No submitted PDS available"}</dd></div>
          <div><dt className="text-muted">Common required documents</dt><dd className="mt-1">{documentReadiness.verified_required_count} of {documentReadiness.required_document_count} types verified.</dd><dd className="mt-2"><WorkflowStatusTag status={documentReadiness.status} /></dd></div>
          {isNonTeaching && <div><dt className="text-muted">Position-specific requirements</dt><dd className="mt-1">{selectedPositions.map((position) => `${position.title}: ${position.requiredDocuments.length ? position.requiredDocuments.map((document) => document.name).join(", ") : "No additional documents"}`).join("; ")}</dd></div>}
        </dl>
        <p className="mt-4 text-sm leading-6 text-muted">Documents awaiting review can support an application. Estimated scores are provisional; your final outcome depends on verification and evaluation.</p>
        {error && <Alert title={error} type="error" showIcon className="mt-4" />}
      </Modal>
    </form>
  );
}
