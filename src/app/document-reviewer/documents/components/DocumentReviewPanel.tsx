"use client";

import { useState, useTransition } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import {
  TRAINING_CERTIFICATE_DOCUMENT_TYPE,
  TRANSCRIPT_DOCUMENT_TYPE,
} from "@/constants/documents";
import {
  EDUCATION_LEVEL_OPTIONS,
  GRADUATE_DEGREE_TYPE_OPTIONS,
} from "@/constants/pds-options";
import { FormInput } from "@/components/form/FormInput";
import { FormSelect } from "@/components/form/FormSelect";
import { FormTextArea } from "@/components/form/FormTextArea";
import { Button } from "@/components/ui/Button";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { DocumentPreviewModal } from "@/components/ui/DocumentPreviewModal";
import type { TorEducationDetails } from "@/types/tor-education-details";
import type { ResubmissionContext } from "@/types/document-review";
import { formatDate } from "@/utils/format-date";
import { createDocumentReviewerPreviewUrl, submitDocumentReview } from "../../actions";
import {
  createDocumentReviewSchema,
  type DocumentReviewValues,
} from "@/app/document-reviewer/documents/schema";

const reviewOptions = [
  { label: "Verified", value: "VERIFIED" },
  { label: "Rejected", value: "REJECTED" },
  { label: "Request resubmission", value: "FOR_RESUBMISSION" },
];

export function DocumentReviewPanel({
  documentId,
  documentStatus,
  documentType,
  trainingHours,
  totalUnits,
  currentHighestEducationLevel,
  isGraduated,
  educationDetails,
  ocrTrainingHours,
  ocrTotalUnits,
  ocrConfidence,
  previousReview,
  resubmissionContext,
  resubmissionContextUnavailable = false,
  hideFileButton = false,
  onReviewSuccess,
  saveLabel = "Save review",
}: {
  documentId: string;
  documentStatus: string;
  documentType: string;
  trainingHours: number | null;
  totalUnits: number | null;
  currentHighestEducationLevel: string | null;
  isGraduated: boolean | null;
  educationDetails: TorEducationDetails | null;
  ocrTrainingHours: number | null;
  ocrTotalUnits: number | null;
  ocrConfidence: number | null;
  previousReview: {
    status: string;
    remarks: string | null;
    reviewed_at: string;
    confirmed_training_hours: number | null;
    confirmed_total_units: number | null;
  } | null;
  resubmissionContext?: ResubmissionContext | null;
  resubmissionContextUnavailable?: boolean;
  hideFileButton?: boolean;
  onReviewSuccess?: () => void;
  saveLabel?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [viewing, setViewing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [reviewSucceeded, setReviewSucceeded] = useState(false);
  const includesTrainingHours =
    documentType === TRAINING_CERTIFICATE_DOCUMENT_TYPE;
  const includesTotalUnits = documentType === TRANSCRIPT_DOCUMENT_TYPE;
  const degreeCompletionConfirmed =
    includesTotalUnits &&
    (educationDetails
      ? educationDetails.level === "COLLEGE"
        ? educationDetails.college_degree_completed === true
        : educationDetails.graduate_degree_completed === true
      : isGraduated === true);
  const requiresTotalUnits =
    includesTotalUnits &&
    (educationDetails
      ? educationDetails.level === "GRADUATE_STUDIES" &&
        educationDetails.graduate_degree_completed === false
      : isGraduated !== true);
  const educationDetailsRows = educationDetails
    ? [
        {
          label: "Education level",
          value:
            educationDetails.level === "COLLEGE"
              ? "College"
              : "Graduate Studies",
        },
        ...(educationDetails.level === "GRADUATE_STUDIES"
          ? [
              {
                label: "Graduate degree type",
                value:
                  GRADUATE_DEGREE_TYPE_OPTIONS.find(
                    ({ value }) =>
                      value === educationDetails.graduate_degree_type,
                  )?.label ?? educationDetails.graduate_degree_type,
              },
              {
                label: "Degree completed",
                value: educationDetails.graduate_degree_completed
                  ? "Yes"
                  : "No",
              },
              ...(educationDetails.graduate_degree_completed === false
                ? [
                    {
                      label: "Current units earned",
                      value: String(
                        educationDetails.graduate_units_earned ?? 0,
                      ),
                    },
                  ]
                : []),
            ]
          : [
              {
                label: "College degree completed",
                value:
                  educationDetails.college_degree_completed == null
                    ? null
                    : educationDetails.college_degree_completed
                      ? "Yes"
                      : "No",
              },
              {
                label: "Highest level or units earned",
                value: educationDetails.highest_level_units_earned,
              },
            ]),
        { label: "Name of school", value: educationDetails.school_name },
        { label: "Degree or course", value: educationDetails.degree_course },
        {
          label: "Period attended",
          value:
            educationDetails.period_from || educationDetails.period_to
              ? `${educationDetails.period_from ?? "?"}–${educationDetails.period_to ?? "?"}`
              : null,
        },
        {
          label: "Scholarship or honors received",
          value: educationDetails.honors_received,
        },
      ].filter((field) => field.value != null && field.value !== "")
    : [];
  const form = useForm<DocumentReviewValues>({
    resolver: yupResolver(
      createDocumentReviewSchema(
        includesTrainingHours,
        includesTotalUnits,
        requiresTotalUnits,
        educationDetails?.level === "GRADUATE_STUDIES",
      ),
    ),
    defaultValues: {
      status: "VERIFIED",
      remarks: "",
      confirmedTrainingHours:
        previousReview?.confirmed_training_hours ??
        trainingHours ??
        ocrTrainingHours,
      confirmedTotalUnits: requiresTotalUnits
        ? previousReview?.confirmed_total_units ?? totalUnits ?? ocrTotalUnits
        : null,
    },
  });
  const reviewStatus = useWatch({ control: form.control, name: "status" });
  const remarks = useWatch({ control: form.control, name: "remarks" }) ?? "";
  const correctionReasons = [
    { label: "Unreadable scan", text: "Please upload a clearer scan or photo. All text and document details must be readable." },
    { label: "Missing pages", text: "Please upload the complete document, including all pages. Some pages are missing from this submission." },
    { label: "Wrong document", text: `Please upload the correct document for ${documentType}. The file submitted does not match this document type.` },
    ...(includesTrainingHours ? [{ label: "Training hours unclear", text: "Please provide a certificate or supporting document that clearly states the training hours completed." }] : []),
    ...(requiresTotalUnits ? [{ label: "Units unclear", text: "Please provide a complete, readable transcript showing the units earned so they can be verified." }] : []),
  ];

  function addCorrectionReason(text: string) {
    const current = form.getValues("remarks");
    if (current.includes(text)) return;
    const next = current.trim() ? `${current.trimEnd()}\n${text}` : text;
    if (next.length > 2000) return;
    form.setValue("remarks", next, { shouldDirty: true, shouldValidate: true });
    form.setFocus("remarks");
  }

  function submitReview(values: DocumentReviewValues) {
    setMessage(null);
    setReviewSucceeded(false);
    startTransition(async () => {
      try {
        const result = await submitDocumentReview({
          documentId,
          status: values.status,
          remarks: values.remarks,
          confirmedTrainingHours: values.confirmedTrainingHours ?? null,
          confirmedTotalUnits: values.confirmedTotalUnits ?? null,
        });
        setMessage(result.message);
        setReviewSucceeded(result.success);
        if (result.success) {
          onReviewSuccess?.();
          router.refresh();
        }
      } catch {
        setMessage("The review could not be saved. Please try again.");
      }
    });
  }

  const reviewPanel = (
    <section className="rounded-lg border border-line bg-panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-ink">Document review</h2>
        <WorkflowStatusTag status={documentStatus} />
      </div>
      {!hideFileButton && !viewing && (
        <Button className="mt-4" onClick={() => setViewing(true)} variant="bordered">
          View document
        </Button>
      )}
      {resubmissionContextUnavailable ? (
        <p className="mt-4 rounded-lg border border-line bg-panel-muted p-4 text-sm text-muted" role="status">Previous correction details could not be loaded. Refresh before checking whether the requested changes were made.</p>
      ) : resubmissionContext && (
        <section className="mt-4 rounded-lg border border-line bg-panel-muted p-4" aria-label="Previous review of replaced document">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Previous review · version {resubmissionContext.previous_version}</h3>
            {resubmissionContext.previous_status && <WorkflowStatusTag status={resubmissionContext.previous_status} />}
          </div>
          {resubmissionContext.reviewed_at && <p className="mt-1 text-xs text-muted">Reviewed {formatDate(resubmissionContext.reviewed_at, "MMM D, YYYY")}</p>}
          <p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink">{resubmissionContext.remarks?.trim() || "No correction remarks were recorded for the replaced document."}</p>
          <p className="mt-3 text-xs leading-5 text-muted">Check the replacement document against these remarks before saving your decision.</p>
        </section>
      )}

      {educationDetailsRows.length > 0 && (
        <section className="mt-4 rounded-lg border border-line-subtle bg-panel-muted p-4">
          <h3 className="text-sm font-semibold text-ink">
            Education details from the TOR upload
          </h3>
          <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            {educationDetailsRows.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-0.5 break-words text-sm text-ink">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {previousReview && (
        <div className="mt-5 rounded-sm bg-panel-muted p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink">Latest review of this upload</p>
            <WorkflowStatusTag status={previousReview.status} />
          </div>
          {previousReview.remarks && (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
              {previousReview.remarks}
            </p>
          )}
          {(previousReview.confirmed_training_hours != null ||
            previousReview.confirmed_total_units != null) && (
              <p className="mt-2 text-sm text-muted">
                Confirmed value:{" "}
                {previousReview.confirmed_training_hours != null
                  ? `${previousReview.confirmed_training_hours} hours`
                  : `${previousReview.confirmed_total_units} units`}
              </p>
            )}
        </div>
      )}

      {documentStatus === "FOR_REVIEW" ? (
        <form
          className="mt-5 space-y-4 border-t border-line-subtle pt-5"
          onSubmit={form.handleSubmit(submitReview)}
        >
          <FormSelect
            control={form.control}
            label="Review result"
            name="status"
            options={reviewOptions}
            required
          />
          {(includesTrainingHours || includesTotalUnits) && (
            <div className="rounded-lg border border-line-subtle bg-panel-muted p-3">
              <p className="text-sm font-medium text-ink">
                Reviewer-confirmed value
              </p>
              <p className="mt-1 text-xs leading-5 text-muted">
                {includesTrainingHours
                  ? `Applicant entered ${trainingHours ?? "no"} hours.`
                  : degreeCompletionConfirmed
                    ? "Applicant indicated the degree is completed."
                    : requiresTotalUnits
                      ? `Applicant entered ${educationDetails?.graduate_units_earned ?? totalUnits ?? "no"} units.`
                      : "College attainment details are shown above."}
                {includesTotalUnits &&
                  currentHighestEducationLevel &&
                  ` Applicant indicated ${EDUCATION_LEVEL_OPTIONS.find(({ value }) => value === currentHighestEducationLevel)?.label ?? currentHighestEducationLevel} as their current highest educational attainment.`}
                {(ocrConfidence != null ||
                  ocrTrainingHours != null ||
                  ocrTotalUnits != null) &&
                  ` OCR suggested ${includesTrainingHours ? ocrTrainingHours ?? "no value" : ocrTotalUnits ?? "no value"} with ${ocrConfidence ?? 0}% confidence.`}{" "}
                Check the source document and confirm or correct the value.
              </p>
              {includesTrainingHours && (
                <FormInput
                  control={form.control}
                  label="Confirmed training hours"
                  min={0}
                  name="confirmedTrainingHours"
                  required
                  step="0.01"
                  type="number"
                />
              )}
              {includesTotalUnits && requiresTotalUnits && (
                <FormInput
                  control={form.control}
                  label="Confirmed transcript units"
                  min={0}
                  name="confirmedTotalUnits"
                  required
                  step={
                    educationDetails?.level === "GRADUATE_STUDIES"
                      ? "1"
                      : "0.01"
                  }
                  type="number"
                />
              )}
            </div>
          )}
          {(reviewStatus === "REJECTED" || reviewStatus === "FOR_RESUBMISSION") && (
            <fieldset className="min-w-0 space-y-2" disabled={pending}>
              <legend className="text-sm font-medium text-ink">Add a correction reason</legend>
              <p className="text-xs leading-5 text-muted">Add one or more reasons, then edit the remarks below. Existing notes are kept. Each reason can be added once; remarks are limited to 2,000 characters.</p>
              <div className="flex flex-wrap gap-2">
                {correctionReasons.map(({ label, text }) => (
                  <Button
                    key={label}
                    type="button"
                    variant="bordered"
                    disabled={pending || remarks.includes(text) || (remarks.trim() ? `${remarks.trimEnd()}\n${text}` : text).length > 2000}
                    onClick={() => addCorrectionReason(text)}
                  >{label}</Button>
                ))}
              </div>
            </fieldset>
          )}
          <FormTextArea
            control={form.control}
            label="Remarks for the applicant"
            maxLength={2000}
            name="remarks"
            placeholder="Explain any issue and the information or document they should provide."
            rows={4}
            showCount
          />
          <Button
            disabled={pending}
            type="submit"
            variant="filled"
          >
            {pending ? "Saving review…" : saveLabel}
          </Button>
          {message && (
            <p
              className={`text-sm ${reviewSucceeded ? "text-primary" : "text-danger"}`}
              role="status"
            >
              {message}
            </p>
          )}
        </form>
      ) : (
        <p className="mt-5 border-t border-line-subtle pt-4 text-sm text-muted">
          This document is not currently waiting for review.
        </p>
      )}
    </section>
  );

  return viewing ? (
    <DocumentPreviewModal
      key={documentId}
      documentId={documentId}
      loadPreview={createDocumentReviewerPreviewUrl}
      onClose={() => setViewing(false)}
      title={documentType}
      reviewLayout
    >
      {reviewPanel}
    </DocumentPreviewModal>
  ) : reviewPanel;
}
