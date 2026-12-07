import { XMarkIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";

type FieldFrameProps = {
  id: string;
  label?: string;
  labelClassName?: string;
  labelMeta?: ReactNode;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
};

export function FieldFrame({
  id,
  label,
  labelClassName,
  labelMeta,
  required,
  error,
  hint,
  children,
}: FieldFrameProps) {
  return (
    <div className="min-w-0">
      {label && (
        <label
          className={
            labelClassName ??
            (labelMeta
              ? "mb-2 flex items-center justify-between gap-3 text-xs font-semibold text-ink"
              : "mb-2 block text-xs font-semibold text-ink")
          }
          htmlFor={id}
          id={`${id}-label`}
        >
          <span>
            {label}
            {required && (
              <span className="ml-1 text-xs font-normal text-muted">(Required)</span>
            )}
          </span>
          {labelMeta}
        </label>
      )}
      {children}
      {(error || hint) && (
        <p
          className={`mt-2 flex items-start gap-1.5 text-xs leading-6 ${error ? "text-danger" : "text-muted"}`}
          id={error ? `${id}-error` : `${id}-hint`}
          role={error ? "alert" : undefined}
        >
          {error && <XMarkIcon aria-hidden="true" className="mt-1 size-4 shrink-0" />}
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
