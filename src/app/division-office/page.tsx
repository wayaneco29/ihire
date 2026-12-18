import Link from "next/link";
import { redirect } from "next/navigation";
import { createPageMetadata } from "@/lib/metadata";
import { getDivisionAssessorContext } from "@/lib/auth/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";

export const metadata = createPageMetadata("Division Office assessments", "Score assigned non-teaching applications and review Division Office results.");

export default async function DivisionOfficePage({ searchParams }: { searchParams: Promise<{ position?: string; status?: string }> }) {
  const context = await getDivisionAssessorContext();
  if (!context) redirect("/");
  const { position, status } = await searchParams;
  const queue = await context.supabase.rpc("get_my_division_assessment_queue");
  const applications = queue.data ?? [];
  const positionOptions = [...new Map(applications.map((item) => [item.position_id, item.position_title])).entries()];
  const filtered = applications.filter((item) => (!position || item.position_id === position)
    && (!status || item.application_status === status));
  return <main className="mx-auto max-w-6xl space-y-6 p-6">
    <PageHeader title="Division Office assessments" eyebrow="Non-teaching" description="Score only applications assigned to you. A designated lead reviews and finalizes results." />
    <form className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-panel p-4" method="get">
      <label className="text-sm font-medium text-ink">Track<input className="mt-1 block w-40 rounded-lg border border-line bg-panel-muted px-3 py-2 text-sm" disabled value="Non-teaching" readOnly /></label>
      <label className="text-sm font-medium text-ink">Position<select className="mt-1 block min-h-10 min-w-56 rounded-lg border border-line bg-panel px-3 py-2 text-sm" defaultValue={position ?? ""} name="position"><option value="">All positions</option>{positionOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
      <label className="text-sm font-medium text-ink">Status<select className="mt-1 block min-h-10 min-w-48 rounded-lg border border-line bg-panel px-3 py-2 text-sm" defaultValue={status ?? ""} name="status"><option value="">All statuses</option>{["SUBMITTED", "UNDER_EVALUATION", "ASSESSMENT_SCORED", "QUALIFIED", "NOT_QUALIFIED", "HIRED", "NOT_SELECTED"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
      <button className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary" type="submit">Filter</button>
    </form>
    {queue.error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">Assessments could not be loaded. Refresh and try again.</p>
      : filtered.length === 0 ? <p className="rounded-lg border border-line bg-panel p-6 text-sm text-muted">No assigned applications match these filters.</p>
        : <div className="overflow-x-auto rounded-xl border border-line bg-panel"><table className="w-full min-w-[45rem] text-left text-sm"><thead className="bg-panel-muted"><tr><th className="p-3">Applicant</th><th className="p-3">Posting and position</th><th className="p-3">Status</th><th className="p-3">Total</th><th className="p-3">Your access</th><th className="p-3">Action</th></tr></thead><tbody>{filtered.map((item) => <tr className="border-t border-line" key={item.application_id}><td className="p-3 font-semibold">{item.applicant_number}</td><td className="p-3">{item.job_title}<span className="block text-muted">{item.position_title} · Non-teaching</span></td><td className="p-3"><WorkflowStatusTag status={item.application_status} /></td><td className="p-3">{item.score_complete ? Number(item.total_points).toFixed(2) : "In progress"}</td><td className="p-3">{[item.assigned_assessor_id === context.user.id ? "Scorer" : null, item.is_lead ? "Lead" : null].filter(Boolean).join(" · ")}</td><td className="p-3"><Link className="font-semibold text-primary underline" href={`/division-office/applications/${item.application_id}`}>Review</Link>{item.is_lead && <Link className="mt-1 block text-primary underline" href={`/division-office/results?job=${item.job_id}&position=${item.position_id}`}>CAR results</Link>}</td></tr>)}</tbody></table></div>}
  </main>;
}
