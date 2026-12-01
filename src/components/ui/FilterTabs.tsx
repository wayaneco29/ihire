"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/utils/cn";

export type FilterTabValue = string | undefined;

export type FilterTabOption<T extends FilterTabValue> = {
  key: string;
  value: T;
  label: ReactNode;
  count?: number;
};

type LinkFilterTabOption<T extends FilterTabValue> = FilterTabOption<T> & {
  href: string;
};

type FilterTabsBaseProps<T extends FilterTabValue> = {
  ariaLabel: string;
  className?: string;
  value: T;
};

export type FilterTabsProps<T extends FilterTabValue = string> =
  | (FilterTabsBaseProps<T> & {
      mode: "buttons";
      onChange: (value: T) => void;
      options: FilterTabOption<T>[];
    })
  | (FilterTabsBaseProps<T> & {
      mode: "links";
      options: LinkFilterTabOption<T>[];
    });

const CONTAINER_CLASS =
  "flex max-w-full flex-wrap items-stretch gap-x-6 border-b border-line";

function tabClassName(isActive: boolean) {
  return cn(
    "inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap border-b-2 px-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    isActive
      ? "border-primary text-primary"
      : "border-transparent text-muted hover:border-line-strong hover:text-ink",
  );
}

function FilterTabContent({
  count,
  label,
}: {
  count?: number;
  label: ReactNode;
}) {
  return (
    <>
      <span>{label}</span>
      {count !== undefined && (
        <span className="text-xs text-muted tabular-nums">{count}</span>
      )}
    </>
  );
}

export function FilterTabs<T extends FilterTabValue>(
  props: FilterTabsProps<T>,
) {
  if (props.mode === "links") {
    return (
      <nav
        aria-label={props.ariaLabel}
        className={cn(CONTAINER_CLASS, props.className)}
      >
        {props.options.map((option) => {
          const isActive = props.value === option.value;

          return (
            <Link
              aria-current={isActive ? "page" : undefined}
              className={tabClassName(isActive)}
              href={option.href}
              key={option.key}
            >
              <FilterTabContent count={option.count} label={option.label} />
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div
      aria-label={props.ariaLabel}
      className={cn(CONTAINER_CLASS, props.className)}
      role="group"
    >
      {props.options.map((option) => {
        const isActive = props.value === option.value;

        return (
          <Button
            aria-pressed={isActive}
            className={tabClassName(isActive)}
            key={option.key}
            onClick={() => props.onChange(option.value)}
            type="button"
            variant="unstyled"
          >
            <FilterTabContent count={option.count} label={option.label} />
          </Button>
        );
      })}
    </div>
  );
}
