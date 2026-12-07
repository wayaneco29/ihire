"use client";

import { Controller, type FieldValues } from "react-hook-form";
import { Radio } from "antd";
import type { ReactNode } from "react";
import { cn } from "@/utils/cn";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";

export type FormRadioOption = {
  label?: ReactNode;
  value: string | number | boolean;
  disabled?: boolean;
};

type FormRadioProps<T extends FieldValues> = FormControlProps<T> & {
  options: FormRadioOption[];
  disabled?: boolean;
  layout?: "inline" | "cards";
  cardColumns?: 1 | 2 | 3;
  className?: string;
};

export function FormRadio<T extends FieldValues>(props: FormRadioProps<T>) {
  const {
    control,
    name,
    label,
    id,
    hint,
    required,
    rules,
    options,
    disabled,
    layout = "inline",
    cardColumns = 1,
    className = "",
  } = props;
  const radioId = fieldId(name, id);
  const cardLayout = layout === "cards";
  const cardColumnClass =
    cardColumns === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : cardColumns === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-1";

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => (
        <FieldFrame
          error={fieldState.error?.message}
          hint={hint}
          id={radioId}
          label={label}
          required={required}
        >
          <Radio.Group
            aria-describedby={
              fieldState.error
                ? `${radioId}-error`
                : hint
                  ? `${radioId}-hint`
                  : undefined
            }
            aria-invalid={fieldState.invalid}
            aria-labelledby={`${radioId}-label`}
            aria-required={required}
            disabled={disabled}
            id={radioId}
            className={cn(cardLayout && "block w-full", className)}
            onBlur={field.onBlur}
            onChange={(event) => field.onChange(event.target.value)}
            value={field.value}
          >
            <div
              className={
                cardLayout
                  ? `grid gap-2 ${cardColumnClass}`
                  : "flex flex-wrap gap-x-5 gap-y-2"
              }
            >
              {options.map((option) => (
                <Radio
                  className={
                    cardLayout
                      ? "m-0! flex min-h-11 w-full items-center! justify-center rounded-lg border border-line-subtle bg-panel px-3 py-2.5 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary [&_.ant-radio]:sr-only [&.ant-radio-wrapper-checked]:border-primary [&.ant-radio-wrapper-checked]:bg-primary-light [&.ant-radio-wrapper-checked]:text-primary-dark"
                      : "min-h-11 items-center!"
                  }
                  disabled={option.disabled}
                  key={String(option.value)}
                  value={option.value}
                >
                  {option.label}
                </Radio>
              ))}
            </div>
          </Radio.Group>
        </FieldFrame>
      )}
    />
  );
}
