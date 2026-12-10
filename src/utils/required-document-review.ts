import { canReplaceVerifiedDocumentType } from "@/constants/documents";

export type RequiredDocumentType = Readonly<{ name: string }>;

export type ApplicationDocumentReviewStatus = Readonly<{
  document_id: string;
  document_type: string;
  document_status: string;
  uploaded_at: string;
  version?: number;
}>;

export type PhysicalDocumentFinding = Readonly<{
  document_id: string;
  finding: string;
}>;

export function getEffectiveRequiredDocuments(
  requiredTypes: readonly RequiredDocumentType[],
  documents: readonly ApplicationDocumentReviewStatus[],
) {
  return requiredTypes.map((requiredType) => {
    const matchingDocuments = documents
      .filter((document) => document.document_type === requiredType.name)
      .sort(
        (left, right) => {
          if (
            left.version !== undefined &&
            right.version !== undefined &&
            left.version !== right.version
          ) {
            return right.version - left.version;
          }
          return (
            new Date(right.uploaded_at).getTime() -
            new Date(left.uploaded_at).getTime()
          );
        },
      );

    if (canReplaceVerifiedDocumentType(requiredType.name)) {
      return (
        matchingDocuments.find(
          (document) => document.document_status === "VERIFIED",
        ) ?? matchingDocuments[0] ?? null
      );
    }

    return matchingDocuments[0] ?? null;
  });
}

export function areRequiredDocumentsVerified(
  requiredTypes: readonly RequiredDocumentType[],
  documents: readonly ApplicationDocumentReviewStatus[],
) {
  return getEffectiveRequiredDocuments(requiredTypes, documents).every(
    (document) => document?.document_status === "VERIFIED",
  );
}

export function areRequiredPhysicalDocumentsLegitimate(
  requiredTypes: readonly RequiredDocumentType[],
  documents: readonly ApplicationDocumentReviewStatus[],
  findings: readonly PhysicalDocumentFinding[],
) {
  const findingsByDocument = new Map(
    findings.map((finding) => [finding.document_id, finding.finding]),
  );

  return getEffectiveRequiredDocuments(requiredTypes, documents).every(
    (document) =>
      document !== null &&
      findingsByDocument.get(document.document_id) === "LEGITIMATE",
  );
}
