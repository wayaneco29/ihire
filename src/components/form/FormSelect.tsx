"use client";

import { Controller, type FieldValues } from "react-hook-form";
import { Select } from "antd";
import type { SelectProps } from "antd";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";

type FormSelectProps<T extends FieldValues> = FormControlProps<T> &
  Omit<
    SelectProps,
    "id" | "value" | "onChange" | "onBlur" | "size" | "className" | "options"
  > & {
  options: NonNullable<SelectProps["options"]>;
  onValueChange?: (value: string) => void;
  visuallyHiddenLabel?: boolean;
};

export function FormSelect<T extends FieldValues>(props: FormSelectProps<T>) {
  const {
    control,
    name,
    label,
    id,
    hint,
    required,
    rules,
    onValueChange,
    visuallyHiddenLabel,
    ...selectProps
  } = props;
  const selectId = fieldId(name, id);

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => (
        <FieldFrame
          error={fieldState.error?.message}
          hint={hint}
          id={selectId}
          label={label}
          labelClassName={visuallyHiddenLabel ? "sr-only" : undefined}
          required={required}
        >
          <Select
            {...selectProps}
            aria-describedby={
              fieldState.error
                ? `${selectId}-error`
                : hint
                  ? `${selectId}-hint`
                  : undefined
            }
            aria-invalid={fieldState.invalid}
            status={fieldState.invalid ? "error" : undefined}
            aria-labelledby={`${selectId}-label`}
            aria-required={required}
            className="w-full"
            id={selectId}
            onBlur={field.onBlur}
            size="medium"
            onChange={(value) => {
              field.onChange(value);
              if (typeof value === "string") onValueChange?.(value);
            }}
            options={selectProps.options}
            value={
              field.value === "" || field.value == null
                ? undefined
                : (field.value as SelectProps["value"])
            }
          />
        </FieldFrame>
      )}
    />
  );
}
