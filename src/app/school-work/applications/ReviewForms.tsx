"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { message as toast } from "antd";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import * as yup from "yup";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { DocumentPreviewModal } from "@/components/ui/DocumentPreviewModal";
import {
  createSchoolDocumentPreviewUrl,
  submitSchoolCriterionScore,
  submitSchoolHeadDecision,
  submitSchoolPhysicalDocumentFinding,
} from "./actions";

const scoreSchema = yup.object({
  points: yup
    .number()
    .transform((value, originalValue) => (originalValue === "" ? null : value))
    .nullable()
    .defined()
    .test(
      "score-required",
      "Enter points for this criterion.",
      (value) => value !== null,
    )
    .min(0, "Points cannot be negative.")
    .test(
      "two-decimals",
      "Enter up to two decimal places.",
      (value) =>
        value == null || Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    ),
});
type ScoreValues = yup.InferType<typeof scoreSchema>;

export function CriterionScoreForm({
  applicationId,
  criterionId,
  criterionTitle,
  maximumPoints,
  existingPoints,
  disabledReason,
}: Readonly<{
  applicationId: string;
  criterionId: string;
  criterionTitle: string;
  maximumPoints: number;
  existingPoints: number | null;
  disabledReason?: string;
}>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    text: string;
    success: boolean;
  } | null>(null);
  const [savedPoints, setSavedPoints] = useState(existingPoints);
  const [isEditing, setIsEditing] = useState(existingPoints === null);
  const defaultValues = useMemo(
    () => ({ points: existingPoints }),
    [existingPoints],
  );
  const form = useForm<ScoreValues>({
    resolver: yupResolver(scoreSchema),
    defaultValues,
    mode: "onChange",
  });

  function submit(values: ScoreValues) {
    if (disabledReason || values.points === null) return;
    setMessage(null);
    startTransition(async () => {
      const result = await submitSchoolCriterionScore({
        applicationId,
        criterionId,
        points: values.points,
      });
      setMessage({ text: result.message, success: result.success });
      if (result.success) {
        setSavedPoints(values.points);
        setIsEditing(false);
        form.reset({ points: values.points });
        router.refresh();
      }
    });
  }

  return (
    <div className="mt-4 w-full space-y-3 rounded-sm bg-primary-light dark:bg-panel p-4">
      {disabledReason && (
        <p className="text-sm text-muted" role="status">
          {disabledReason}
        </p>
      )}
      {savedPoints !== null && !isEditing ? (
        <>
          <FormInput
            control={form.control}
            label={`Your score for ${criterionTitle}`}
            id={`criterion-score-${criterionId}`}
            name="points"
            type="number"
            min={0}
            className="disabled:bg-panel-muted!"
            max={maximumPoints}
            step="0.01"
            required
            disabled
            hint={`Maximum ${maximumPoints.toFixed(2)} points`}
          />
          <Button
            type="button"
            variant="bordered"
            disabled={Boolean(disabledReason)}
            onClick={() => {
              setMessage(null);
              form.reset({ points: savedPoints });
              setIsEditing(true);
            }}
          >
            Edit score
          </Button>
        </>
      ) : (
        <form className="space-y-3" onSubmit={form.handleSubmit(submit)}>
          <FormInput
            control={form.control}
            label={`Your score for ${criterionTitle}`}
            id={`criterion-score-${criterionId}`}
            name="points"
            type="number"
            min={0}
            max={maximumPoints}
            step="0.01"
            required
            disabled={pending || Boolean(disabledReason)}
            hint={`Maximum ${maximumPoints.toFixed(2)} points`}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={pending || Boolean(disabledReason) || !form.formState.isValid}
            >
              {pending
                ? "Saving…"
                : savedPoints === null
                  ? "Submit score"
                  : "Update score"}
            </Button>
            {savedPoints !== null && (
              <Button
                type="button"
                variant="bordered"
                disabled={pending}
                onClick={() => {
                  form.reset({ points: savedPoints });
                  setMessage(null);
                  setIsEditing(false);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
      {message && (
        <p
          className={
            message.success ? "text-sm text-success" : "text-sm text-danger"
          }
          role="status"
        >
          {message.text}
        </p>
      )}
    </div>
  );
}

function VerifySchoolDocumentButton({
  applicationId,
  documentId,
  onSuccess,
}: Readonly<{
  applicationId: string;
  documentId: string;
  onSuccess: () => void;
}>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    text: string;
    success: boolean;
  } | null>(null);

  function verify() {
    setMessage(null);
    startTransition(async () => {
      const result = await submitSchoolPhysicalDocumentFinding({
        applicationId,
        documentId,
        finding: "LEGITIMATE",
        remarks: "",
      });
      setMessage({ text: result.message, success: result.success });
      if (result.success) {
        router.refresh();
        onSuccess();
      }
    });
  }

  return (
    <div className="mt-4 flex flex-col gap-3 rounded-sm border border-line-subtle bg-panel p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-sm font-semibold text-ink">Verify document</h3>
        <p className="mt-1 text-sm text-muted">
          Confirm that the physical document is legitimate.
        </p>
        {message && (
          <p
            className={
              message.success
                ? "mt-2 text-sm text-success"
                : "mt-2 text-sm text-danger"
            }
            role="status"
          >
            {message.text}
          </p>
        )}
      </div>
      <Button disabled={pending} loading={pending} onClick={verify}>
        {pending ? "Verifying…" : "Verify"}
      </Button>
    </div>
  );
}

const decisionSchema = yup.object({
  result: yup.string().oneOf(["QUALIFIED", "NOT_QUALIFIED"]).required(),
  remarks: yup
    .string()
    .max(2000, "Remarks must be 2,000 characters or fewer.")
    .defined(),
});
type DecisionValues = yup.InferType<typeof decisionSchema>;

export function SchoolHeadDecisionForm({
  applicationId,
  canQualify,
}: Readonly<{ applicationId: string; canQualify: boolean }>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [messageApi, contextHolder] = toast.useMessage();
  const form = useForm<DecisionValues>({
    resolver: yupResolver(decisionSchema),
    defaultValues: {
      result: undefined,
      remarks: "",
    },
    mode: "onChange",
  });

  function submit(values: DecisionValues) {

    startTransition(async () => {
      const result = await submitSchoolHeadDecision({
        applicationId,
        ...values,
      });
      if (result.success) messageApi.success(result.message);
      else messageApi.error(result.message);
      if (result.success) router.refresh();
    });
  }

  return (
    <form className="mt-4 space-y-3" onSubmit={form.handleSubmit(submit)}>
      {contextHolder}
      <FormSelect
        control={form.control}
        label="School Head decision"
        name="result"
        placeholder="Choose a decision"
        disabled={pending}
        options={[
          { label: "Qualified", value: "QUALIFIED", disabled: !canQualify },
          { label: "Not Qualified", value: "NOT_QUALIFIED" },
        ]}
        required
      />
      <FormInput
        control={form.control}
        label="Decision remarks"
        name="remarks"
        maxLength={2000}
      />
      <Button type="submit" disabled={pending || !form.formState.isValid}>
        {pending ? "Saving…" : "Record decision"}
      </Button>
    </form>
  );
}

export function SchoolDocumentReviewButton({
  applicationId,
  documentId,
  documentType,
  canVerify,
  disabledReason,
}: Readonly<{
  applicationId: string;
  documentId: string;
  documentType: string;
  canVerify: boolean;
  disabledReason?: string;
}>) {
  const [isOpen, setIsOpen] = useState(false);
  const loadPreview = useCallback(
    ({ documentId: previewDocumentId }: { documentId: string }) =>
      createSchoolDocumentPreviewUrl({
        applicationId,
        documentId: previewDocumentId,
      }),
    [applicationId],
  );

  return (
    <>
      <Button onClick={() => setIsOpen(true)} type="button" variant="ghost">
        Review
      </Button>
      {isOpen && (
        <DocumentPreviewModal
          key={documentId}
          documentId={documentId}
          loadPreview={loadPreview}
          onClose={() => setIsOpen(false)}
          title={documentType}
        >
          {canVerify ? (
            <VerifySchoolDocumentButton
              applicationId={applicationId}
              documentId={documentId}
              onSuccess={() => setIsOpen(false)}
            />
          ) : disabledReason ? (
            <p className="mt-4 rounded-sm border border-line-subtle bg-panel p-4 text-sm text-muted" role="status">
              {disabledReason}
            </p>
          ) : null}
        </DocumentPreviewModal>
      )}
    </>
  );
}
