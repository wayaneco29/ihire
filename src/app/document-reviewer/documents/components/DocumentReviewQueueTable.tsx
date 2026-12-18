"use client";

import { useEffect, useState } from "react";
import { Input, Modal, Pagination, Select, Table } from "antd";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableEmptyState } from "@/components/ui/TableEmptyState";
import { loadApplicantReviewDocuments } from "../../actions";
import { ApplicantDocumentReviewList } from "./ApplicantDocumentReviewList";
import type { ColumnsType } from "antd/es/table";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";

type ReviewerApplicant = {
  applicantNumber: string;
  documentCount: number;
  documentTypes: string[];
  documents: { type: string; uploadedAt: string; isResubmission: boolean }[];
};

function getColumns(onReview: (applicantNumber: string) => void): ColumnsType<ReviewerApplicant> {
  return [
    {
      title: "Applicant",
      dataIndex: "applicantNumber",
      key: "applicant",
      render: (applicantNumber: string) => (
        <span className="font-semibold text-ink">
          Applicant {applicantNumber}
        </span>
      ),
    },
    {
      title: "Documents",
      key: "documents",
      render: (_, applicant) => (
        <div>
          <p>
            {applicant.documentCount} document
            {applicant.documentCount === 1 ? "" : "s"} awaiting review
          </p>
          <p className="mt-1 text-xs text-muted">
            {applicant.documentTypes.join(", ")}
          </p>
        </div>
      ),
    },
    {
      title: "Status",
      key: "status",
      width: 150,
      render: () => <WorkflowStatusTag status="FOR_REVIEW" />,
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      width: 220,
      align: "right",
      className: "pr-6!",
      render: (_, applicant) => (
        <Button variant="bordered" onClick={() => onReview(applicant.applicantNumber)}>
          Review documents
        </Button>
      ),
    },
  ];
}

export function DocumentReviewQueueTable({
  applicants,
  now,
}: {
  applicants: ReviewerApplicant[];
  now: number;
}) {
  const [selectedApplicant, setSelectedApplicant] = useState<string | null>(null);
  const [completedApplicants, setCompletedApplicants] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [documentType, setDocumentType] = useState<string | undefined>();
  const [ageDays, setAgeDays] = useState(0);
  const [submission, setSubmission] = useState("all");
  const filteredApplicants = applicants.filter((applicant) =>
    applicant.applicantNumber.toLowerCase().includes(search.trim().toLowerCase()) &&
    applicant.documents.some((document) =>
      (!documentType || document.type === documentType) &&
      (!ageDays || now - Date.parse(document.uploadedAt) >= ageDays * 86_400_000) &&
      (submission === "all" || document.isResubmission === (submission === "resubmission")),
    ),
  );
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredApplicants.length / pageSize)));
  const visibleApplicants = filteredApplicants.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  function changePage(nextPage: number, nextPageSize: number) {
    setPage(nextPage);
    setPageSize(nextPageSize);
  }
  const nextApplicant = filteredApplicants.find((applicant) =>
    applicant.applicantNumber !== selectedApplicant && !completedApplicants.includes(applicant.applicantNumber),
  );

  return (
    <>
      <div className="space-y-3 border-b border-line p-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div><label htmlFor="review-search" className="mb-1 block text-xs font-medium text-ink">Applicant number</label>
            <Input id="review-search" allowClear placeholder="Search applicant number" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></div>
          <div><label htmlFor="review-type" className="mb-1 block text-xs font-medium text-ink">Document type</label>
            <Select id="review-type" className="w-full" allowClear placeholder="All document types" value={documentType}
              options={[...new Set(applicants.flatMap((applicant) => applicant.documentTypes))].sort().map((type) => ({ label: type, value: type }))}
              onChange={(value) => { setDocumentType(value); setPage(1); }} /></div>
          <div><label htmlFor="review-age" className="mb-1 block text-xs font-medium text-ink">Upload age</label>
            <Select id="review-age" className="w-full" value={ageDays} options={[{ label: "Any time", value: 0 }, { label: "At least 3 days", value: 3 }, { label: "At least 7 days", value: 7 }, { label: "At least 14 days", value: 14 }]}
              onChange={(value) => { setAgeDays(value); setPage(1); }} /></div>
          <div><label htmlFor="review-submission" className="mb-1 block text-xs font-medium text-ink">Submission</label>
            <Select id="review-submission" className="w-full" value={submission} options={[{ label: "All submissions", value: "all" }, { label: "Resubmissions", value: "resubmission" }, { label: "First submissions", value: "first" }]}
              onChange={(value) => { setSubmission(value); setPage(1); }} /></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted" role="status">{filteredApplicants.length} of {applicants.length} applicants match. Opening an applicant shows all their pending documents.</p>
          {(search || documentType || ageDays || submission !== "all") ? <Button type="button" variant="ghost" onClick={() => { setSearch(""); setDocumentType(undefined); setAgeDays(0); setSubmission("all"); setPage(1); }}>Clear filters</Button> : null}
        </div>
      </div>
      <div className="md:hidden">
        <ul className="divide-y divide-line">
          {visibleApplicants.length === 0 ? (
            <li>
              <TableEmptyState
                description="Try another applicant number or clear the filters."
                title="No matching applicants"
              />
            </li>
          ) : visibleApplicants.map((applicant) => (
            <li className="space-y-3 p-4" key={applicant.applicantNumber}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">Applicant {applicant.applicantNumber}</h2>
                <WorkflowStatusTag status="FOR_REVIEW" />
              </div>
              <p className="text-sm text-muted">{applicant.documentCount} document{applicant.documentCount === 1 ? "" : "s"} awaiting review</p>
              <p className="text-xs text-muted">{applicant.documentTypes.join(", ")}</p>
              <Button block onClick={() => setSelectedApplicant(applicant.applicantNumber)} variant="bordered">Review documents</Button>
            </li>
          ))}
        </ul>
        {filteredApplicants.length > pageSize && (
          <Pagination className="p-4" current={currentPage} pageSize={pageSize} total={filteredApplicants.length} onChange={changePage} simple />
        )}
      </div>
      <div className="hidden md:block">
        <Table<ReviewerApplicant>
          className="[&_.ant-table-thead>tr>th]:bg-panel-muted [&_.ant-table-thead>tr>th]:px-4 [&_.ant-table-thead>tr>th]:py-3 [&_.ant-table-thead>tr>th]:text-ink [&_.ant-table-tbody>tr>td]:border-line-subtle [&_.ant-table-tbody>tr>td]:bg-panel [&_.ant-table-tbody>tr>td]:px-4 [&_.ant-table-tbody>tr>td]:py-4 [&_.ant-table-tbody>tr>td]:text-ink"
          columns={getColumns(setSelectedApplicant)}
          dataSource={filteredApplicants}
          locale={{
            emptyText: (
              <TableEmptyState
                description="Try another applicant number or clear the filters."
                title="No matching applicants"
              />
            ),
          }}
          pagination={
            filteredApplicants.length > 0
              ? {
                  current: currentPage,
                  pageSize,
                  onChange: changePage,
                  pageSizeOptions: [25, 50, 100],
                  showSizeChanger: true,
                  showTotal: (total) => `${total} applicants awaiting review`,
                }
              : false
          }
          rowKey="applicantNumber"
          scroll={{ x: 760 }}
          size="middle"
        />
      </div>
      {selectedApplicant && (
        <Modal
          centered destroyOnHidden footer={<Button onClick={() => setSelectedApplicant(null)} variant="bordered">Close review</Button>} open width={960}
          title={`Review documents - Applicant ${selectedApplicant}`}
          onCancel={() => setSelectedApplicant(null)}
        >
          <div className="max-h-[78dvh] overflow-y-auto">
            <ApplicantReviewContent
              key={selectedApplicant}
              applicantNumber={selectedApplicant}
              onComplete={() => setCompletedApplicants((current) => [...current, selectedApplicant])}
              completedAction={nextApplicant
                ? <Button variant="filled" onClick={() => setSelectedApplicant(nextApplicant.applicantNumber)}>Next applicant: {nextApplicant.applicantNumber}</Button>
                : <div className="space-y-3"><p className="text-sm text-muted">No other applicants remain in the current filtered queue.</p><Button variant="bordered" onClick={() => setSelectedApplicant(null)}>Back to queue</Button></div>}
            />
          </div>
        </Modal>
      )}
    </>
  );
}

function ApplicantReviewContent({ applicantNumber, onComplete, completedAction }: {
  applicantNumber: string;
  onComplete: () => void;
  completedAction: React.ReactNode;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadApplicantReviewDocuments>> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadApplicantReviewDocuments(applicantNumber).then(
      (documents) => { if (!cancelled) setResult(documents); },
      () => {
        if (!cancelled) setResult({ success: false, message: "Documents could not be loaded. Please try again." });
      },
    );
    return () => { cancelled = true; };
  }, [applicantNumber, attempt]);

  if (!result) return <p className="py-8 text-center text-sm text-muted" role="status">Loading documents...</p>;
  if (!result.success) {
    return (
      <EmptyState
        title="Documents unavailable" description={result.message}
        action={<Button onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Retry</Button>}
      />
    );
  }

  return (
    <>
      {result.warning && <p className="mt-4 text-sm text-muted" role="status">{result.warning}</p>}
      <ApplicantDocumentReviewList
        applicantNumber={applicantNumber}
        documents={result.documents}
        onComplete={onComplete}
        completedAction={completedAction}
        onReviewSuccess={(documentId) => setResult((current) => current?.success ? {
          ...current, documents: current.documents.filter((document) => document.documentId !== documentId),
        } : current)}
      />
    </>
  );
}
