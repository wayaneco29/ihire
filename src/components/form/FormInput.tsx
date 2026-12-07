"use client";

import { useContext } from "react";
import { Controller, type FieldValues } from "react-hook-form";
import { Input } from "antd";
import type { InputProps } from "antd";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";
import { FormUppercaseContext } from "./FormUppercaseContext";
import { cn } from "@/utils/cn";

type FormInputProps<T extends FieldValues> = FormControlProps<T> &
  Omit<InputProps, "id" | "value" | "onChange" | "onBlur"> & {
    onValueChange?: (value: string) => void;
  };

export function FormInput<T extends FieldValues>(props: FormInputProps<T>) {
  const {
    control,
    name,
    label,
    id,
    hint,
    required,
    rules,
    onValueChange,
    ...inputProps
  } = props;
  const inputId = fieldId(name, id);
  const uppercase = useContext(FormUppercaseContext);

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => (
        <FieldFrame
          error={fieldState.error?.message}
          hint={hint}
          id={inputId}
          label={label}
          required={required}
        >
          <Input
            {...inputProps}
            className={cn(inputProps.className, uppercase && "uppercase")}
            aria-describedby={
              fieldState.error
                ? `${inputId}-error`
                : hint
                  ? `${inputId}-hint`
                  : undefined
            }
            aria-invalid={fieldState.invalid}
            status={fieldState.invalid ? "error" : undefined}
            aria-labelledby={`${inputId}-label`}
            aria-required={required}
            id={inputId}
            name={field.name}
            onBlur={field.onBlur}
            size="medium"
            onChange={(event) => {
              const value = uppercase
                ? event.target.value.toUpperCase()
                : event.target.value;
              field.onChange(uppercase ? value : event);
              onValueChange?.(value);
            }}
            onWheel={(event) => {
              inputProps.onWheel?.(event);
              if (inputProps.type === "number") event.currentTarget.blur();
            }}
            ref={field.ref}
            value={
              (uppercase && typeof field.value === "string"
                ? field.value.toUpperCase()
                : (field.value ?? "")) as InputProps["value"]
            }
          />
        </FieldFrame>
      )}
    />
  );
}
