"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "antd";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { createDivisionEvidencePreview, finalizeDivisionResult, saveDivisionScore } from "../../actions";

type Criterion = { id: string; key: string; title: string; description: string | null; maximum: number; points: number | null; remarks: string };
type Evidence = { documentId: string; name: string; version: number; status: string };
type Education = { level: string; school: string | null; degree: string | null; year: number | null };
type Training = { title: string; hours: number | null; dateFrom: string | null };
type Experience = { position: string; organization: string; dateFrom: string; dateTo: string | null };
export type DivisionCase = {
  applicationId: string; jobId: string; jobTitle: string; positionId: string; positionTitle: string;
  applicantNumber: string; status: string; pdsVersion: number; minimumPoints: number | null;
  scoreComplete: boolean; totalPoints: number; canScore: boolean; canFinalize: boolean;
  qualificationNotes: string | null; criteria: Criterion[]; documents: Evidence[];
  education: Education[]; training: Training[]; experience: Experience[];
  result: string | null; resultRemarks: string | null;
};
type Change = { id: string; criterion_id: string; old_points: number | null; new_points: number; old_remarks: string | null; new_remarks: string; changed_at: string };

export function DivisionAssessmentPanel({ assessment, history }: { assessment: DivisionCase; history: Change[] }) {
  const router = useRouter();
  const [scores, setScores] = useState<Record<string, string>>(() => Object.fromEntries(assessment.criteria.map((criterion) => [criterion.id, criterion.points == null ? "" : String(criterion.points)])));
  const [remarks, setRemarks] = useState<Record<string, string>>(() => Object.fromEntries(assessment.criteria.map((criterion) => [criterion.id, criterion.remarks ?? ""])));
  const [result, setResult] = useState<"QUALIFIED" | "NOT_QUALIFIED">("QUALIFIED");
  const [resultRemarks, setResultRemarks] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  async function save(criterion: Criterion) {
    const points = Number(scores[criterion.id]);
    if (scores[criterion.id] === "" || !Number.isFinite(points) || points < 0 || points > criterion.maximum || Math.abs(points * 100 - Math.round(points * 100)) >= 1e-8) {
      setFeedback({ success: false, message: `Enter 0 to ${criterion.maximum} points, with up to two decimal places.` }); return;
    }
    setBusy(criterion.id); setFeedback(null);
    try {
      const response = await saveDivisionScore({ applicationId: assessment.applicationId, criterionId: criterion.id, points, remarks: remarks[criterion.id] ?? "" });
      setFeedback(response); if (response.success) router.refresh();
    } finally { setBusy(null); }
  }
  async function finalize() {
    setBusy("result"); setFeedback(null);
    try {
      const response = await finalizeDivisionResult({ applicationId: assessment.applicationId, result, remarks: resultRemarks });
      setFeedback(response); if (response.success) router.refresh();
    } finally { setBusy(null); }
  }
  async function preview(document: Evidence) {
    setBusy(document.documentId); setFeedback(null);
    try {
      const response = await createDivisionEvidencePreview({ applicationId: assessment.applicationId, documentId: document.documentId });
      if (response.success && response.url) setPreviewUrls((current) => ({ ...current, [document.documentId]: response.url! }));
      else setFeedback({ success: false, message: response.message });
    } finally { setBusy(null); }
  }
  return <div className="space-y-6">
    {feedback && <Alert message={feedback.message} showIcon type={feedback.success ? "success" : "error"} />}
    <section className="rounded-xl border border-line bg-panel p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-ink">Assessment overview</h2><p className="mt-1 text-sm text-muted">{assessment.positionTitle} · Non-teaching · Division Office</p></div><WorkflowStatusTag status={assessment.status} /></div><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3"><div><dt className="text-muted">PDS</dt><dd>Version {assessment.pdsVersion}</dd></div><div><dt className="text-muted">Current total</dt><dd>{assessment.scoreComplete ? `${Number(assessment.totalPoints).toFixed(2)} / 100` : "Scoring in progress"}</dd></div><div><dt className="text-muted">Minimum</dt><dd>{assessment.minimumPoints ?? "Not configured"}</dd></div></dl>{assessment.qualificationNotes && <p className="mt-4 whitespace-pre-wrap text-sm text-muted">{assessment.qualificationNotes}</p>}</section>
    <section className="rounded-xl border border-line bg-panel p-5"><h2 className="text-lg font-semibold text-ink">Submitted PDS records</h2><div className="mt-4 grid gap-5 lg:grid-cols-3"><div><h3 className="font-semibold">Education</h3><ul className="mt-2 space-y-2 text-sm text-muted">{assessment.education.map((item, index) => <li key={index}>{item.level}: {item.degree || item.school || "No details"}{item.year ? ` (${item.year})` : ""}</li>)}</ul></div><div><h3 className="font-semibold">Training</h3><ul className="mt-2 space-y-2 text-sm text-muted">{assessment.training.map((item, index) => <li key={index}>{item.title}{item.hours == null ? "" : ` · ${item.hours} hours`}</li>)}</ul></div><div><h3 className="font-semibold">Experience</h3><ul className="mt-2 space-y-2 text-sm text-muted">{assessment.experience.map((item, index) => <li key={index}>{item.position} · {item.organization}</li>)}</ul></div></div></section>
    <section className="rounded-xl border border-line bg-panel p-5"><h2 className="text-lg font-semibold text-ink">Attached documents</h2><p className="mt-1 text-sm text-muted">The online document reviewer verifies these files. Scoring does not change verification status.</p><ul className="mt-4 divide-y divide-line">{assessment.documents.map((document) => <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={document.documentId}><div className="text-sm"><span className="font-semibold">{document.name}</span><span className="ml-2 text-muted">Version {document.version} · {document.status.replaceAll("_", " ")}</span></div>{previewUrls[document.documentId] ? <a className="font-semibold text-primary underline" href={previewUrls[document.documentId]} rel="noopener noreferrer" target="_blank">Open secure preview</a> : <button className="font-semibold text-primary underline disabled:opacity-50" disabled={busy !== null} onClick={() => void preview(document)} type="button">Get preview</button>}</li>)}</ul></section>
    <section className="rounded-xl border border-line bg-panel p-5"><h2 className="text-lg font-semibold text-ink">Criteria and scores</h2><p className="mt-1 text-sm text-muted">Use the published maximum and guidance for this position. Each application has one assigned scorer for every criterion.</p><div className="mt-4 space-y-4">{assessment.criteria.map((criterion) => <div className="rounded-lg border border-line p-4" key={criterion.id}><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-ink">{criterion.title}</h3><span className="text-sm text-muted">Maximum {criterion.maximum}</span></div>{criterion.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{criterion.description}</p>}<div className="mt-3 flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Points<input className="mt-1 block w-28 rounded-lg border border-line bg-panel px-3 py-2" disabled={!assessment.canScore || !["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED"].includes(assessment.status)} max={criterion.maximum} min="0" onChange={(event) => setScores((current) => ({ ...current, [criterion.id]: event.target.value }))} step="0.01" type="number" value={scores[criterion.id] ?? ""} /></label><label className="min-w-56 flex-1 text-sm font-medium">Remarks<input className="mt-1 block w-full rounded-lg border border-line bg-panel px-3 py-2" disabled={!assessment.canScore || !["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED"].includes(assessment.status)} maxLength={2000} onChange={(event) => setRemarks((current) => ({ ...current, [criterion.id]: event.target.value }))} type="text" value={remarks[criterion.id] ?? ""} /></label>{assessment.canScore && ["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED"].includes(assessment.status) && <button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50" disabled={busy !== null} onClick={() => void save(criterion)} type="button">Save score</button>}</div></div>)}</div></section>
    {history.length > 0 && <section className="rounded-xl border border-line bg-panel p-5"><h2 className="text-lg font-semibold text-ink">Score changes</h2><ul className="mt-3 divide-y divide-line text-sm">{history.map((change) => <li className="py-2" key={change.id}>{assessment.criteria.find((criterion) => criterion.id === change.criterion_id)?.title ?? "Criterion"}: {change.old_points == null ? "New" : change.old_points} → {change.new_points}<span className="ml-2 text-muted">{formatPhilippineDateTime(change.changed_at)}</span>{change.new_remarks && <p className="text-muted">{change.new_remarks}</p>}</li>)}</ul></section>}
    {assessment.canFinalize && <section className="rounded-xl border border-line bg-panel p-5"><h2 className="text-lg font-semibold text-ink">Finalize qualification</h2><p className="mt-1 text-sm text-muted">Qualification requires every criterion scored and all attached required documents verified. SDS records the separate hiring decision.</p>{assessment.result ? <p className="mt-3 text-sm font-semibold">Final result: {assessment.result.replaceAll("_", " ")}. {assessment.resultRemarks}</p> : <div className="mt-4 space-y-3"><label className="block text-sm font-medium">Result<select className="mt-1 block min-h-10 rounded-lg border border-line bg-panel px-3 py-2" onChange={(event) => setResult(event.target.value as "QUALIFIED" | "NOT_QUALIFIED")} value={result}><option value="QUALIFIED">Qualified</option><option value="NOT_QUALIFIED">Not Qualified</option></select></label><label className="block text-sm font-medium">Remarks<textarea className="mt-1 block min-h-24 w-full rounded-lg border border-line bg-panel px-3 py-2" maxLength={2000} onChange={(event) => setResultRemarks(event.target.value)} value={resultRemarks} /></label><button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50" disabled={busy !== null || !assessment.scoreComplete || assessment.status !== "ASSESSMENT_SCORED" || (result === "NOT_QUALIFIED" && !resultRemarks.trim())} onClick={() => void finalize()} type="button">Finalize result</button></div>}</section>}
  </div>;
}
