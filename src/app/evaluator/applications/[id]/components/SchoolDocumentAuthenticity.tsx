"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormRadio, FormTextArea } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import type { Tables } from "@/types/database";
import { formatStatusLabel } from "@/utils/format-status-label";
import { recordApplicationDocumentAuthenticityFinding } from "../../actions";
import {
  documentAuthenticityFindingSchema,
  type DocumentAuthenticityFindingValues,
} from "../../schema";

type Document = {
  document_id: string;
  document_type: string;
  document_status: string;
  uploaded_at: string;
};
type Finding = Pick<
  Tables<"application_document_authenticity_reviews">,
  "document_id" | "finding" | "remarks" | "reviewed_at"
>;

function formFinding(value?: string): DocumentAuthenticityFindingValues["finding"] {
  if (value === "LEGITIMATE") return value;
  if (value === "NEEDS_CLOSER_LOOK" || value === "CONCERN") {
    return "NEEDS_CLOSER_LOOK";
  }
  return value === "NOT_LEGITIMATE" ? value : "";
}

function DocumentFindingEditor({
  applicationId,
  document,
  existing,
}: {
  applicationId: string;
  document: Document;
  existing?: Finding;
}) {
  const [message, setMessage] = useState<{ text: string; success: boolean } | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { isDirty, isSubmitting },
  } =
    useForm<DocumentAuthenticityFindingValues, unknown, DocumentAuthenticityFindingValues>({
      resolver: yupResolver(documentAuthenticityFindingSchema),
      defaultValues: {
        finding: formFinding(existing?.finding),
        remarks: existing?.remarks ?? "",
      },
    });
  const remarks = useWatch({ control, name: "remarks" }) ?? "";

  useEffect(() => {
    reset({
      finding: formFinding(existing?.finding),
      remarks: existing?.remarks ?? "",
    });
  }, [existing?.finding, existing?.remarks, reset]);

  const submit = handleSubmit(async (values) => {
    setMessage(null);
    const result = await recordApplicationDocumentAuthenticityFinding({
      applicationId,
      documentId: document.document_id,
      ...values,
    });
    setMessage({ text: result.message, success: result.success });
    if (result.success) reset(values);
  });

  const hasSavedFinding = Boolean(existing) || Boolean(message?.success);

  return (
    <form
      className="grid gap-4 rounded-lg border border-line bg-panel p-4 sm:p-5"
      onSubmit={submit}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="font-semibold text-ink">{document.document_type}</h3>
        <WorkflowStatusTag
          label={`Document status: ${formatStatusLabel(document.document_status)}`}
          status={document.document_status}
        />
      </div>

      <FormRadio<DocumentAuthenticityFindingValues>
        control={control}
        cardColumns={3}
        label="Authenticity finding"
        layout="cards"
        name="finding"
        options={[
          { label: "Appears legitimate", value: "LEGITIMATE" },
          { label: "Needs a closer look", value: "NEEDS_CLOSER_LOOK" },
          { label: "Appears not legitimate", value: "NOT_LEGITIMATE" },
        ]}
        required
      />

      <FormTextArea<DocumentAuthenticityFindingValues>
        control={control}
        label="Remarks"
        labelMeta={
          <span className="shrink-0 text-xs font-normal text-muted">
            {remarks.length ? `${remarks.length} / 2000` : "Optional · 0 / 2000"}
          </span>
        }
        maxLength={2000}
        name="remarks"
        placeholder="Add notes, such as what looked irregular"
        rows={3}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite" className="text-sm">
          {isDirty ? (
            <span className="text-muted">Unsaved changes</span>
          ) : hasSavedFinding ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-status-ok-fg">
              <CheckIcon aria-hidden="true" className="size-4" />
              Saved
            </span>
          ) : (
            <span className="text-muted">No finding recorded yet</span>
          )}
        </div>
        <Button
          className="text-sm font-medium"
          disabled={isSubmitting}
          loading={isSubmitting}
          type="submit"
          variant="bordered"
        >
          Save finding
        </Button>
      </div>
      {message && !message.success && (
        <p className="text-sm text-danger" role="alert">
          {message.text}
        </p>
      )}
    </form>
  );
}

export function SchoolDocumentAuthenticity({
  applicationId,
  documents,
  findings,
  unavailable,
}: {
  applicationId: string;
  documents: Document[];
  findings: Finding[];
  unavailable: boolean;
}) {
  const findingByDocumentId = new Map(
    findings.map((finding) => [finding.document_id, finding]),
  );

  return (
    <section className="mt-5 rounded-lg border border-line bg-panel-muted p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-ink">School evaluator document authenticity</h2>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-muted">
          Record an authenticity finding for each document. This school finding does not change the document status or replace verification by the Document Reviewer.
        </p>
      </div>
      {unavailable ? (
        <Alert message="Document authenticity findings could not be loaded." showIcon type="error" />
      ) : documents.length === 0 ? (
        <p className="text-sm text-muted">No supporting documents are attached to this application.</p>
      ) : (
        <div className="space-y-3">
          {documents.map((document) => (
            <DocumentFindingEditor
              applicationId={applicationId}
              document={document}
              existing={findingByDocumentId.get(document.document_id)}
              key={document.document_id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
