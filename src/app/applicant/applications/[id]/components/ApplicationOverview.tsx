import Link from "next/link";
import { ArrowDownTrayIcon, CalendarDaysIcon } from "@heroicons/react/24/outline";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import { formatDate } from "@/utils/format-date";
import { formatPhilippineDateTime } from "@/utils/philippine-time";
import { getApplicantApplicationGuidance } from "@/utils/applicant-application-guidance";

const actionClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const linkClass = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function ApplicationOverview({ applicationId, jobId, status, reason, position, destination, destinationLabel, destinationDetails, divisionOffice, appliedAt, evaluationAt, nowMs, canResubmit, specialOrder }: {
  applicationId: string;
  jobId: string;
  status: string;
  reason: string | null;
  position: string;
  destination: string;
  destinationLabel: string;
  destinationDetails: string | null;
  divisionOffice: boolean;
  appliedAt: string;
  evaluationAt: string | null;
  nowMs: number;
  canResubmit: boolean;
  specialOrder: "available" | "pending" | "unavailable";
}) {
  const guidance = getApplicantApplicationGuidance(status, canResubmit, divisionOffice);
  const evaluationUpcoming = evaluationAt !== null && Date.parse(evaluationAt) > nowMs;
  const showSchedule = ["SUBMITTED", "UNDER_EVALUATION"].includes(status);
  const unsuccessful = ["REJECTED", "NOT_QUALIFIED", "NOT_SELECTED"].includes(status);

  return (
    <section aria-label="Current application and next step" className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="grid lg:grid-cols-[1.2fr_1fr]">
        <div className="p-5 sm:p-7">
          <WorkflowStatusTag status={status} />
          <h2 className="mt-4 max-w-xl text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl">{guidance.title}</h2>
          <p className="mt-3 text-sm text-muted">Submitted <time dateTime={appliedAt}>{formatDate(appliedAt, "MMM D, YYYY")}</time></p>
          <dl className="mt-6 grid gap-4 border-t border-line-subtle pt-5 sm:grid-cols-2">
            <div><dt className="text-xs font-medium text-muted">Position</dt><dd className="mt-1 text-sm font-semibold leading-6 text-ink">{position}</dd></div>
            <div><dt className="text-xs font-medium text-muted">{destinationLabel}</dt><dd className="mt-1 text-sm font-semibold leading-6 text-ink">{destination}</dd>{destinationDetails && <dd className="mt-1 text-xs leading-5 text-muted">{destinationDetails}</dd>}</div>
          </dl>
        </div>
        <div className="border-t border-line bg-panel-muted/40 p-5 sm:p-7 lg:border-l lg:border-t-0">
          <h3 className="text-base font-semibold text-ink">What happens next</h3>
          <p className="mt-3 text-sm leading-6 text-muted">{guidance.nextStep}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            {status === "REJECTED" && canResubmit ? <><Link className={actionClass} href={`/applicant/jobs/${jobId}`}>Resubmit application</Link><Link className={linkClass} href="/applicant/documents">Review documents</Link></>
              : status === "HIRED" && specialOrder === "available" ? <a className={actionClass} href={`/applicant/applications/${applicationId}/special-order`}><ArrowDownTrayIcon aria-hidden="true" className="size-4" />Download Special Order</a>
                : unsuccessful ? <Link className={actionClass} href="/applicant/jobs">Browse opportunities</Link>
                  : <Link className={actionClass} href="/applicant/notifications">View notifications</Link>}
            {!unsuccessful && status !== "HIRED" && <Link className={linkClass} href="/applicant/documents">Review documents</Link>}
          </div>
          {status === "HIRED" && specialOrder !== "available" && <p className="mt-3 text-sm leading-6 text-muted" role="status">{specialOrder === "unavailable" ? "Special Order availability could not be checked. Refresh to try again." : "Your Special Order has not been made available yet."}</p>}
          {showSchedule && <div className="mt-5 flex items-start gap-3 border-t border-line pt-4"><CalendarDaysIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" /><div><h3 className="text-sm font-semibold text-ink">{evaluationAt ? evaluationUpcoming ? "Upcoming evaluation" : "Evaluation start date" : "Evaluation schedule"}</h3><p className="mt-1 text-sm leading-6 text-muted">{evaluationAt ? <><time dateTime={evaluationAt}>{formatPhilippineDateTime(evaluationAt)}</time><span className="block text-xs">Philippine time. This schedule applies to the job posting.</span></> : "No evaluation date has been announced for this posting."}</p></div></div>}
        </div>
      </div>
      {reason && <div className="border-t border-line bg-panel-muted/40 px-5 py-4 sm:px-7"><h3 className="text-sm font-semibold text-ink">Recorded reason</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted">{reason}</p></div>}
    </section>
  );
}
