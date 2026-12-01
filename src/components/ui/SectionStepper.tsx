"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/utils/cn";

export type StepStatus = "complete" | "attention" | "not_started";
export type StepperStep = {
  id: string;
  label: string;
  status: StepStatus;
  statusLabel?: string;
  disabled?: boolean;
};

const STATUS_LABELS: Record<StepStatus, string> = {
  complete: "Complete",
  attention: "Needs attention",
  not_started: "Not started",
};
const STATUS_CLASSES: Record<StepStatus, string> = {
  complete: "border-transparent bg-primary-light text-primary-dark",
  attention: "border-warning bg-panel text-warning",
  not_started: "border-line-strong bg-panel text-muted",
};

export function SectionStepper({ steps, activeId, onSelect, className, label = "Sections" }: {
  steps: StepperStep[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
  label?: string;
}) {
  const viewport = useRef<HTMLElement>(null);
  const active = useRef<HTMLSpanElement>(null);
  const lastComplete = steps.findLastIndex((step) => step.status === "complete");

  useEffect(() => {
    const container = viewport.current;
    const pill = active.current;
    if (!container || !pill || container.scrollWidth <= container.clientWidth) return;
    const offset = pill.getBoundingClientRect().left - container.getBoundingClientRect().left;
    container.scrollLeft += offset - (container.clientWidth - pill.offsetWidth) / 2;
  }, [activeId]);

  return (
    <nav ref={viewport} aria-label={label} className={cn("relative overflow-x-auto px-1 pt-1 pb-20 -mb-14 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:overflow-visible", className)}>
      <ol className="flex min-w-max items-center xl:min-w-0">
        {steps.map((step, index) => (
          <li key={step.id} className={cn("flex items-center", index < steps.length - 1 && "flex-1")}>
            {step.id === activeId ? (
              <span ref={active} aria-current="step" className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-brand-gold py-1 pr-4 pl-1 text-base font-semibold text-status-warn-fg">
                <span className="grid size-8 place-items-center rounded-full bg-panel font-bold text-primary">{index + 1}</span>
                {step.label}
              </span>
            ) : (
              <div className="group relative shrink-0">
                <button type="button" aria-disabled={step.disabled || undefined} aria-label={`${step.label}: ${step.statusLabel ?? STATUS_LABELS[step.status]}`} onClick={() => { if (!step.disabled) onSelect(step.id); }} className={cn("grid size-11 place-items-center rounded-full border-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", STATUS_CLASSES[step.status], step.disabled ? "cursor-not-allowed" : "cursor-pointer")}>
                  {index + 1}
                </button>
                <span aria-hidden="true" className={cn("pointer-events-none absolute top-full z-50 mt-2 hidden w-max max-w-64 rounded-lg bg-ink px-3 py-2 text-sm text-panel shadow-dropdown group-hover:block group-focus-within:block", index >= steps.length - 3 ? "right-0" : index === 0 ? "left-0" : "left-1/2 -translate-x-1/2")}>
                  <span className="block">{step.label}</span>
                  <span className="block text-xs opacity-80">{step.statusLabel ?? STATUS_LABELS[step.status]}</span>
                </span>
              </div>
            )}
            {index < steps.length - 1 && <span aria-hidden="true" className={cn("h-0.5 min-w-4 flex-1", index < lastComplete ? "bg-primary" : "bg-line")} />}
          </li>
        ))}
      </ol>
    </nav>
  );
}
