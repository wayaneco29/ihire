import { ArrowDownIcon, CheckCircleIcon, DocumentTextIcon } from "@heroicons/react/24/outline";
import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";

type AttentionItem = { id: string; name: string; missing: boolean };

export function DocumentsOverview({ verified, required, status, attention, awaitingReview, pending }: {
  verified: number;
  required: number;
  status: string;
  attention: AttentionItem[];
  awaitingReview: number;
  pending: number;
}) {
  return (
    <section aria-label="Document overview" className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="grid lg:grid-cols-[1fr_1.15fr]">
        <div className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">Your document checklist</h2>
            <WorkflowStatusTag status={status === "NEEDS_RESUBMISSION" ? "FOR_RESUBMISSION" : status} label={status === "NEEDS_RESUBMISSION" ? "Needs correction" : undefined} />
          </div>
          <p className="mt-5 text-sm text-muted"><strong className="mr-2 text-4xl font-bold tracking-tight text-ink">{verified}<span className="text-xl font-normal text-muted"> / {required}</span></strong>required types verified</p>
          <progress aria-label="Required document types verified" className="mt-4 h-2 w-full overflow-hidden rounded-full accent-primary [&::-webkit-progress-bar]:bg-panel-muted [&::-webkit-progress-value]:bg-primary" max={Math.max(required, 1)} value={verified} />
          <p className="mt-3 max-w-lg text-sm leading-6 text-muted">Required documents awaiting review also meet the document requirement for applying.</p>
          <dl className="mt-5 flex flex-wrap gap-x-7 gap-y-3 border-t border-line-subtle pt-4 text-sm">
            <div><dt className="text-muted">Awaiting review</dt><dd className="mt-1 text-lg font-semibold text-ink">{awaitingReview}</dd></div>
            <div><dt className="text-muted">Ready to submit</dt><dd className="mt-1 text-lg font-semibold text-ink">{pending}</dd></div>
          </dl>
        </div>
        <div className="border-t border-line bg-panel-muted/40 p-5 sm:p-7 lg:border-l lg:border-t-0">
          <div className="flex items-center gap-2">
            {attention.length ? <DocumentTextIcon className="size-5 text-primary" aria-hidden="true" /> : <CheckCircleIcon className="size-5 text-primary" aria-hidden="true" />}
            <h2 className="text-base font-semibold text-ink">{attention.length ? "What needs your attention" : "No corrections needed"}</h2>
          </div>
          {attention.length ? (
            <ul className="mt-3 divide-y divide-line-subtle">
              {attention.map((item) => <li key={item.id}><a className="flex min-h-14 items-center justify-between gap-3 rounded-md py-3 text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" href={`#${item.id}`}><span><span className="block font-semibold">{item.name}</span><span className="mt-0.5 block text-xs text-muted">{item.missing ? "Upload your first copy" : "Review feedback and upload a corrected copy"}</span></span><ArrowDownIcon aria-hidden="true" className="size-4 shrink-0" /></a></li>)}
            </ul>
          ) : <p className="mt-3 text-sm leading-6 text-muted">{pending ? "Your uploaded files are ready. Submit them together below to start verification." : awaitingReview ? "Your documents are with the reviewer. You can check each file’s status below." : "Your required files are up to date. You can add supporting records or update an eligible verified document below."}</p>}
        </div>
      </div>
    </section>
  );
}
