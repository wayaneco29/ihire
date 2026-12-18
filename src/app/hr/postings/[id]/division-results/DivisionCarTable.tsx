"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "antd";
import { saveDivisionAdministration } from "./actions";

export type CarRow = {
  applicationId: string; applicantNumber: string; applicantName: string | null; status: string; totalPoints: number | null;
  profileId: string; rank: number | null; criteria: Record<string, number>;
  result: string | null; resultRemarks: string | null; finalizedAt: string | null;
  backgroundInvestigation: string | null; appointmentNotes: string | null;
  probationNotes: string | null; district: string | null;
};
type Criterion = { key: string; title: string; maximum: number };
const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

export function DivisionCarTable({ jobId, positionTitle, rows, criteria, editable = true }: { jobId: string; positionTitle: string; rows: CarRow[]; criteria: Criterion[]; editable?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<CarRow | null>(null);
  const [values, setValues] = useState({ backgroundInvestigation: "", appointmentNotes: "", probationNotes: "", district: "" });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  function edit(row: CarRow) {
    setSelected(row); setFeedback(null);
    setValues({ backgroundInvestigation: row.backgroundInvestigation ?? "", appointmentNotes: row.appointmentNotes ?? "", probationNotes: row.probationNotes ?? "", district: row.district ?? "" });
  }
  function download() {
    const headers = ["Rank", "Applicant number", "Applicant name", "Status", "Profile ID", ...criteria.map((item) => `${item.title} (${item.maximum})`), "Total rating", "Result", "Finalized at", "Remarks", "Background investigation", "Appointment", "Probation", "District"];
    const lines = [headers.map(csvCell).join(","), ...rows.map((row) => [row.rank, row.applicantNumber, row.applicantName, row.status, row.profileId, ...criteria.map((item) => row.criteria?.[item.key]), row.totalPoints, row.result, row.finalizedAt, row.resultRemarks, row.backgroundInvestigation, row.appointmentNotes, row.probationNotes, row.district].map(csvCell).join(","))];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${positionTitle.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-car.csv`; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function save() {
    if (!selected) return;
    setBusy(true); setFeedback(null);
    try {
      const result = await saveDivisionAdministration({ jobId, applicationId: selected.applicationId, ...values });
      setFeedback(result); if (result.success) { setSelected(null); router.refresh(); }
    } finally { setBusy(false); }
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-ink">{positionTitle}</h2><p className="text-sm text-muted">Rankings use completed scores within this vacancy and its published criteria profile. Administrative fields stay separate from points.</p></div><button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary" onClick={download} type="button">Download CSV</button></div>
    {feedback && <Alert message={feedback.message} showIcon type={feedback.success ? "success" : "error"} />}
    <div className="overflow-x-auto rounded-xl border border-line bg-panel"><table className="w-full min-w-max text-left text-xs"><thead className="bg-panel-muted"><tr><th className="p-3">Rank</th><th className="p-3">Applicant number / name</th>{criteria.map((item) => <th className="max-w-36 p-3" key={item.key}>{item.title}<span className="block font-normal text-muted">Max {item.maximum}</span></th>)}<th className="p-3">Total</th><th className="p-3">Status / result</th><th className="p-3">Background investigation</th><th className="p-3">Appointment</th><th className="p-3">Probation</th><th className="p-3">District</th>{editable && <th className="p-3">Action</th>}</tr></thead><tbody>{rows.map((row) => <tr className="border-t border-line align-top" key={row.applicationId}><td className="p-3">{row.rank ?? "—"}</td><td className="p-3 font-semibold">{row.applicantNumber}<span className="block font-normal text-muted">{row.applicantName}</span></td>{criteria.map((item) => <td className="p-3 tabular-nums" key={item.key}>{row.criteria?.[item.key] ?? "—"}</td>)}<td className="p-3 font-semibold tabular-nums">{row.totalPoints == null ? "—" : Number(row.totalPoints).toFixed(2)}</td><td className="p-3">{row.status.replaceAll("_", " ")}{row.finalizedAt && <span className="block text-muted">Finalized {row.finalizedAt.slice(0, 10)}</span>}{row.resultRemarks && <span className="block max-w-44 text-muted">{row.resultRemarks}</span>}</td><td className="max-w-36 p-3">{row.backgroundInvestigation || "—"}</td><td className="max-w-36 p-3">{row.appointmentNotes || "—"}</td><td className="max-w-36 p-3">{row.probationNotes || "—"}</td><td className="p-3">{row.district || "—"}</td>{editable && <td className="p-3"><button className="font-semibold text-primary underline" onClick={() => edit(row)} type="button">Edit details</button></td>}</tr>)}</tbody></table>{rows.length === 0 && <p className="p-5 text-sm text-muted">No division applications are recorded for this position.</p>}</div>
    {selected && <div className="rounded-xl border border-line bg-panel p-5"><h3 className="font-semibold text-ink">Administrative details · {selected.applicantNumber}</h3><p className="mt-1 text-sm text-muted">These fields do not change assessment points or rank.</p><div className="mt-4 grid gap-4 sm:grid-cols-2">{(["backgroundInvestigation", "appointmentNotes", "probationNotes", "district"] as const).map((key) => <label className="text-sm font-medium" key={key}>{({ backgroundInvestigation: "Background investigation", appointmentNotes: "Appointment", probationNotes: "Probation", district: "District" })[key]}<textarea className="mt-1 block min-h-20 w-full rounded-lg border border-line bg-panel px-3 py-2" maxLength={key === "district" ? 200 : 1000} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} value={values[key]} /></label>)}</div><div className="mt-4 flex gap-3"><button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50" disabled={busy} onClick={() => void save()} type="button">Save details</button><button className="min-h-10 rounded-lg border border-line px-4 text-sm" disabled={busy} onClick={() => setSelected(null)} type="button">Cancel</button></div></div>}
  </section>;
}

