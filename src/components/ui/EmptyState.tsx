import type { ReactNode } from "react";
import { InboxIcon } from "@heroicons/react/24/outline";
import { cn } from "@/utils/cn";

type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: ReactNode;
  iconClassName?: string;
  contentClassName?: string;
  headingClassName?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  iconClassName,
  contentClassName,
  headingClassName,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex w-full flex-col items-center justify-center px-4 text-center",
        compact ? "min-h-32 py-6" : "min-h-48 py-8",
        className,
      )}
    >
      <div
        className={cn(
          "flex w-full min-w-0 max-w-md flex-col items-center",
          contentClassName,
        )}
      >
        <div
            aria-hidden="true"
            className={cn(
              "mb-2 grid size-10 shrink-0 place-items-center rounded-full bg-panel-muted text-muted [&>svg]:size-5",
              iconClassName,
            )}
          >
            {icon ?? <InboxIcon className="size-5" />}
        </div>
        <div className="w-full min-w-0">
          <h2
            className={cn(
              "text-sm font-semibold text-ink",
              headingClassName,
            )}
          >
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
          )}
          {action && <div className="mt-3 flex flex-wrap items-center justify-center gap-2 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">{action}</div>}
        </div>
      </div>
    </section>
  );
}
