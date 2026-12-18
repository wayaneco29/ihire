"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Select } from "antd";
import { setDivisionApplicationAssessor, setDivisionAssessmentLead } from "./actions";

type Application = { application_id: string; applicant_number: string; position_title: string; assessor_profile_id: string | null; assessor_email: string | null };
type Assessor = { profile_id: string; email: string; is_active: boolean };

export function AssessorRoster({ jobId, applications, assessors, leadId }: { jobId: string; applications: Application[]; assessors: Assessor[]; leadId: string | null }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; success: boolean } | null>(null);
  async function assign(applicationId: string, assessorId: string | null) {
    setBusyId(applicationId);
    setFeedback(null);
    try {
      const result = await setDivisionApplicationAssessor(jobId, applicationId, assessorId);
      setFeedback({ message: result.message, success: result.success });
      if (result.success) router.refresh();
    } finally { setBusyId(null); }
  }
  return <section className="space-y-4">
    <p className="text-sm text-muted">Assign one active assessor to each application. Each assessor scores all eight criteria for their assigned applicant.</p>
    {feedback && <Alert type={feedback.success ? "success" : "error"} showIcon message={feedback.message} />}
    <div className="rounded-lg border border-line bg-panel-muted p-4"><label className="block text-sm font-semibold text-ink">Designated assessment lead</label><p className="mt-1 text-sm text-muted">The lead reviews completed scores and finalizes Qualified or Not Qualified. A scorer cannot finalize their own application.</p><Select aria-label="Designated assessment lead" className="mt-3 w-full max-w-md" disabled={busyId === "lead"} loading={busyId === "lead"} value={leadId ?? ""} options={[{ value: "", label: "No lead designated" }, ...assessors.map((assessor) => ({ value: assessor.profile_id, label: assessor.email + (assessor.is_active ? "" : " (inactive)"), disabled: !assessor.is_active }))]} onChange={async (value) => { setBusyId("lead"); setFeedback(null); try { const result = await setDivisionAssessmentLead(jobId, value || null); setFeedback(result); if (result.success) router.refresh(); } finally { setBusyId(null); } }} /></div>
    {applications.length === 0 ? <p className="rounded-lg border border-line p-5 text-sm text-muted">No division-office applications are waiting in this posting.</p>
      : <div className="overflow-x-auto rounded-lg border border-line"><table className="w-full min-w-[38rem] text-left text-sm"><thead className="bg-panel-muted"><tr><th className="p-3">Applicant</th><th className="p-3">Position</th><th className="p-3">Assigned assessor</th></tr></thead><tbody>{applications.map((item) => <tr key={item.application_id} className="border-t border-line"><td className="p-3">{item.applicant_number}</td><td className="p-3">{item.position_title}</td><td className="p-3"><Select aria-label={`Assessor for ${item.applicant_number}`} className="w-full min-w-64" disabled={busyId === item.application_id} loading={busyId === item.application_id} value={item.assessor_profile_id ?? ""} options={[{ value: "", label: "Unassigned" }, ...assessors.map((assessor) => ({ value: assessor.profile_id, label: assessor.email + (assessor.is_active ? "" : " (inactive)"), disabled: !assessor.is_active }))]} onChange={(value) => { void assign(item.application_id, value || null); }} /></td></tr>)}</tbody></table></div>}
  </section>;
}
