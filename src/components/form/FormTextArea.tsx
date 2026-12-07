"use client";

import { useContext } from "react";
import type { ReactNode } from "react";
import { Controller, type FieldValues } from "react-hook-form";
import { Input } from "antd";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";
import { FormUppercaseContext } from "./FormUppercaseContext";
import { cn } from "@/utils/cn";

type FormTextAreaProps<T extends FieldValues> = FormControlProps<T> & {
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  showCount?: boolean;
  className?: string;
  labelMeta?: ReactNode;
};

export function FormTextArea<T extends FieldValues>(
  props: FormTextAreaProps<T>,
) {
  const {
    control,
    name,
    label,
    labelMeta,
    id,
    hint,
    required,
    rules,
    ...textAreaProps
  } = props;
  const textAreaId = fieldId(name, id);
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
          id={textAreaId}
          label={label}
          labelMeta={labelMeta}
          required={required}
        >
          <Input.TextArea
            {...textAreaProps}
            className={cn(textAreaProps.className, uppercase && "uppercase")}
            aria-describedby={
              fieldState.error
                ? `${textAreaId}-error`
                : hint
                  ? `${textAreaId}-hint`
                  : undefined
            }
            aria-invalid={fieldState.invalid}
            status={fieldState.invalid ? "error" : undefined}
            aria-labelledby={`${textAreaId}-label`}
            aria-required={required}
            id={textAreaId}
            name={field.name}
            onBlur={field.onBlur}
            onChange={(event) =>
              field.onChange(
                uppercase ? event.target.value.toUpperCase() : event,
              )
            }
            size="medium"
            ref={field.ref}
            value={
              uppercase && typeof field.value === "string"
                ? field.value.toUpperCase()
                : ((field.value ?? "") as string)
            }
          />
        </FieldFrame>
      )}
    />
  );
}
