import { JobPostingContent } from "@/components/job-postings/JobPostingContent";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { postingDeadlineToIso } from "@/utils/posting-deadline";
import type { PostingValues } from "../schema";

export function PostingReview({ values, positions, pdfUrl, pdfName, locked }: {
  values: PostingValues;
  positions: { id: string; title: string }[];
  pdfUrl: string | null;
  pdfName?: string;
  locked: boolean;
}) {
  let deadline = "Not set";
  try { if (values.deadline) deadline = formatPhilippineDateTime(postingDeadlineToIso(values.deadline)); } catch { deadline = "Choose a valid deadline"; }
  return <div className="text-ink">
    <h2 className="text-2xl font-bold">{values.title || "Untitled posting"}</h2>
    {values.hiringTrack === "NON_TEACHING" && <p className="mt-2 rounded-lg border border-line bg-panel-muted p-3 text-sm">Applicants go directly to the Division Office for assessment. They will not choose a school.</p>}
    <dl className="mt-4 grid gap-4 rounded-lg bg-panel-muted p-4 sm:grid-cols-2">
      <div><dt className="text-xs text-muted">Application deadline (Philippine time)</dt><dd className="mt-1 font-semibold">{deadline}</dd></div>
      <div><dt className="text-xs text-muted">Available slots</dt><dd className="mt-1 font-semibold">{values.slots || "Not set"} shared across this posting</dd></div>
      <div><dt className="text-xs text-muted">Hiring type</dt><dd className="mt-1">{values.hiringTrack === "TEACHING" ? "Teaching" : values.hiringTrack === "NON_TEACHING" ? "Non-teaching" : "Not selected"}</dd></div>
      <div><dt className="text-xs text-muted">Evaluation start date</dt><dd className="mt-1">{values.evaluationScheduledAt || "Not scheduled"}</dd></div>
    </dl>
    <h3 className="mt-5 font-semibold">Positions and minimum scores</h3>
    <ul className="mt-2 divide-y divide-line">
      {values.positionIds.map((id) => <li key={id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{positions.find((p) => p.id === id)?.title ?? "Position unavailable"}</span><span>Minimum: {values.minimumScores.find((score) => score.position_id === id)?.minimum_total_points ?? "Not set"} points</span></li>)}
    </ul>
    {!values.positionIds.length && <p className="mt-2 text-sm text-muted">No positions selected.</p>}
    <JobPostingContent description={values.description || "No description yet."} requirements={values.requirements.filter((item) => item.trim())} requirementsPdfUrl={pdfUrl} />
    {pdfName && <p className="text-sm text-muted">Requirements attachment: {pdfName}</p>}
    <p className="mt-4 rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm leading-6">{locked ? "This posting's scoring rules are already locked. Confirm the changes before saving." : "Publishing makes this posting available to applicants and locks its scoring rules. Review the selected profiles and cutoffs before confirming."}</p>
  </div>;
}
