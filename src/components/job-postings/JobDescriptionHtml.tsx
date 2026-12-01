import { cn } from "@/utils/cn";
import { sanitizeJobDescriptionHtml } from "@/utils/sanitize-job-description";
import { JOB_DESCRIPTION_PROSE_CLASSES } from "./job-description-classes";

export function JobDescriptionHtml({
  description,
  className,
}: Readonly<{ description: string; className?: string }>) {
  return (
    <div
      className={cn(JOB_DESCRIPTION_PROSE_CLASSES, className)}
      dangerouslySetInnerHTML={{
        __html: sanitizeJobDescriptionHtml(description),
      }}
    />
  );
}
