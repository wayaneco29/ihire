"use client";

import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert } from "antd";
import { useForm } from "react-hook-form";
import { FormSelect, FormTextArea } from "@/components/form";
import { Button } from "@/components/ui/Button";
import type { Tables } from "@/types/database";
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
  return value === "LEGITIMATE" || value === "CONCERN" ? value : "";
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
  const { control, handleSubmit, reset, formState: { isSubmitting } } =
    useForm<DocumentAuthenticityFindingValues, unknown, DocumentAuthenticityFindingValues>({
      resolver: yupResolver(documentAuthenticityFindingSchema),
      defaultValues: {
        finding: formFinding(existing?.finding),
        remarks: existing?.remarks ?? "",
      },
    });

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
  });

  return (
    <form className="grid gap-3 rounded-lg border border-line bg-panel p-4 md:grid-cols-[minmax(14rem,1fr)_minmax(13rem,0.8fr)_minmax(14rem,1fr)_auto] md:items-end" onSubmit={submit}>
      <div className="min-w-0">
        <p className="font-semibold text-ink">{document.document_type}</p>
        <p className="mt-1 text-xs text-muted">
          Current required-document status: {document.document_status}
        </p>
      </div>
      <FormSelect<DocumentAuthenticityFindingValues>
        control={control}
        label={`Authenticity finding for ${document.document_type}`}
        name="finding"
        options={[
          { label: "Appears legitimate", value: "LEGITIMATE" },
          { label: "Flag for further review", value: "CONCERN" },
        ]}
        placeholder="Select finding"
        required
      />
      <FormTextArea<DocumentAuthenticityFindingValues>
        control={control}
        label={`Remarks for ${document.document_type}`}
        maxLength={2000}
        name="remarks"
        placeholder="Optional notes"
        rows={2}
        showCount
      />
      <Button
        className="w-full md:w-auto"
        disabled={isSubmitting}
        loading={isSubmitting}
        type="submit"
        variant="filled"
      >
        Save finding
      </Button>
      {message && (
        <Alert
          className="md:col-span-4"
          message={message.text}
          showIcon
          type={message.success ? "success" : "error"}
        />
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
          Record whether each document appears legitimate. This is a separate school finding and does not change the document status or replace verification by the Document Reviewer.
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
