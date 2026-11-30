import { InformationCircleIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

type StatusTagProps = {
  children: ReactNode;
  className?: string;
  icon?: ReactNode | false;
};

export function StatusTag({ children, className, icon = <InformationCircleIcon aria-hidden="true" className="size-3 shrink-0" /> }: StatusTagProps) {
  return (
    <span
      className={cn(
        "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-semibold leading-5",
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
