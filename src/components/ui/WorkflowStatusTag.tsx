import {
  CheckIcon,
  ClockIcon,
  InformationCircleIcon,
  PaperAirplaneIcon,
  PencilIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { formatStatusLabel } from "@/utils/format-status-label";

export function WorkflowStatusTag({ status, label }: {
  status: string;
  label?: string;
  /** Kept for existing callers; all workflow chips now use the seal palette. */
  appearance?: "seal";
}) {
  const success = ["VERIFIED", "APPROVED", "QUALIFIED", "HIRED", "OPEN", "FILLED"].includes(status);
  const failure = ["NOT_QUALIFIED", "REJECTED", "FOR_RESUBMISSION", "NOT_SELECTED"].includes(status);
  const pending = ["EXPIRED", "DRAFT", "PENDING", "FOR_REVIEW", "UNDER_EVALUATION", "ASSESSMENT_SCHEDULED"].includes(status);
  const Icon = success ? CheckIcon : failure ? XMarkIcon : status === "DRAFT"
    ? PencilIcon : pending ? ClockIcon : status === "SUBMITTED"
      ? PaperAirplaneIcon : InformationCircleIcon;
  const colors = success ? "bg-status-ok-bg text-status-ok-fg"
    : failure ? "bg-status-bad-bg text-status-bad-fg"
      : pending ? "bg-status-warn-bg text-status-warn-fg"
        : "bg-status-info-bg text-status-info-fg";

  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold leading-5 ${colors}`}>
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {label ?? formatStatusLabel(status)}
    </span>
  );
}
