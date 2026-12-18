import { createPageMetadata } from "@/lib/metadata";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getDocumentReviewerContext } from "@/lib/auth/server";
import { DocumentReviewQueueTable } from "./components/DocumentReviewQueueTable";

export const metadata = createPageMetadata(
  "Document review queue",
  "Review submitted applicant documents awaiting verification.",
);

export default async function DocumentReviewQueuePage() {
  const reviewer = await getDocumentReviewerContext();
  if (!reviewer) {
    return <EmptyState title="Reviewer access unavailable" description="Your session could not be verified. Refresh the page or sign out and sign in again." />;
  }

  const { data: documents, error } = await reviewer.supabase
    .from("v_document_review_queue")
    .select(
      "document_id, applicant_number, document_type, document_status, uploaded_at",
    )
    .order("uploaded_at", { ascending: true });

  const replacementResult = await reviewer.supabase
    .from("documents")
    .select("id, replaces_document_id")
    .eq("status", "FOR_REVIEW");
  if (error || replacementResult.error) {
    return (
      <>
        <PageHeader
          description="Review documents submitted by applicants."
          eyebrow="Document Reviewer"
          title="Review queue"
        />
        <div className="mt-7">
          <EmptyState
            description="Refresh this page to try loading the document queue again."
            title="Documents temporarily unavailable"
          />
        </div>
      </>
    );
  }

  const documentsByApplicant = new Map<
    string,
    NonNullable<typeof documents>
  >();
  for (const document of documents ?? []) {
    const applicantDocuments =
      documentsByApplicant.get(document.applicant_number) ?? [];
    applicantDocuments.push(document);
    documentsByApplicant.set(document.applicant_number, applicantDocuments);
  }
  const replacementsById = new Map(
    (replacementResult.data ?? []).map((document) => [document.id, document.replaces_document_id]),
  );
  const applicants = Array.from(
    documentsByApplicant,
    ([applicantNumber, applicantDocuments]) => ({
      applicantNumber,
      documentCount: applicantDocuments.length,
      documentTypes: [
        ...new Set(applicantDocuments.map((document) => document.document_type)),
      ],
      documents: applicantDocuments.map((document) => ({
        type: document.document_type,
        uploadedAt: document.uploaded_at,
        isResubmission: Boolean(replacementsById.get(document.document_id)),
      })),
    }),
  );

  // Capture one request-time reference for consistent server/client age filtering.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  return (
    <>
      <PageHeader
        description="Review and verify applicant documents online. Complete required reviews before the scheduled evaluation so school evaluators can focus on ratings."
        eyebrow="Document Reviewer"
        title="Review queue"
      />
      {applicants.length ? (
        <div className="mt-6 overflow-hidden rounded-lg border border-line bg-panel">
          <DocumentReviewQueueTable applicants={applicants} now={now} />
        </div>
      ) : (
        <div className="mt-7">
          <EmptyState
            description="New documents submitted by applicants will appear here."
            title="The review queue is clear"
          />
        </div>
      )}
    </>
  );
}
