import { WorkflowStatusTag } from "@/components/ui/WorkflowStatusTag";
import type { PostingDisplayStatus } from "@/utils/job-posting-status";

export function PostingStatusPill({ status }: Readonly<{
  status: PostingDisplayStatus;
  compact?: boolean;
}>) {
  return <WorkflowStatusTag status={status} />;
}
