import { useId, type HTMLAttributes, type ReactNode } from "react";
import { SurfaceCard } from "@/components/ui/SurfaceCard";
import { cn } from "@/utils/cn";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
  contentClassName?: string;
  contentId?: string;
  contentPadding?: boolean;
  header?: ReactNode;
  headerClassName?: string;
  headingClassName?: string;
  headingLevel?: "h3" | "h4";
  title?: ReactNode;
  tone?: "default" | "muted" | "interactive";
};

export function PdsSectionCard({
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  children,
  className,
  contentClassName,
  contentId,
  contentPadding = true,
  header,
  headerClassName,
  headingClassName,
  headingLevel = "h3",
  title,
  tone = "default",
  ...props
}: Props) {
  const generatedHeadingId = useId();
  const Heading = headingLevel;
  const hasTitle = title !== undefined && title !== null;
  const hasHeader = header !== undefined && header !== null && header !== false;
  const hasChildren =
    children !== undefined && children !== null && children !== false;

  return (
    <SurfaceCard
      as="section"
      aria-label={ariaLabel}
      aria-labelledby={
        ariaLabelledBy ?? (hasTitle ? generatedHeadingId : undefined)
      }
      className={cn("overflow-hidden rounded-lg!", className)}
      tone={tone}
      {...props}
    >
      {hasHeader ? (
        <div className={headerClassName}>{header}</div>
      ) : hasTitle ? (
        <header
          className={cn(
            "border-b border-line-subtle bg-primary-light px-3 py-2 sm:px-5 sm:py-3",
            headerClassName,
          )}
        >
          <Heading
            className={cn(
              "text-sm font-semibold text-primary-dark sm:text-base",
              headingClassName,
            )}
            id={generatedHeadingId}
          >
            {title}
          </Heading>
        </header>
      ) : null}
      {hasChildren && (
        <div
          className={cn(
            contentPadding ? "p-3 sm:p-5" : undefined,
            contentClassName,
          )}
          id={contentId}
        >
          {children}
        </div>
      )}
    </SurfaceCard>
  );
}
