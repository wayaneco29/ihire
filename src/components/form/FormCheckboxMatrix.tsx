"use client";

import type { ReactNode } from "react";
import { Checkbox } from "antd";
import { Controller, type FieldValues } from "react-hook-form";
import { FieldFrame } from "./FieldFrame";
import { fieldId, type FormControlProps } from "./field-types";

export type FormCheckboxMatrixColumn = {
  value: string;
  label: ReactNode;
  meta?: ReactNode;
  disabled?: boolean;
};

export type FormCheckboxMatrixRow = {
  key: string;
  label: ReactNode;
  cells: ReactNode[];
};

type FormCheckboxMatrixProps<T extends FieldValues> = FormControlProps<T> & {
  columns: FormCheckboxMatrixColumn[];
  rows: FormCheckboxMatrixRow[];
  disabled?: boolean;
};

export function FormCheckboxMatrix<T extends FieldValues>(
  props: FormCheckboxMatrixProps<T>,
) {
  const {
    control,
    name,
    label,
    id,
    hint,
    required,
    rules,
    columns,
    rows,
    disabled,
  } = props;
  const matrixId = fieldId(name, id);

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field, fieldState }) => {
        const selectedValues = new Set(
          Array.isArray(field.value) ? (field.value as string[]) : [],
        );

        return (
          <FieldFrame
            error={fieldState.error?.message}
            hint={hint}
            id={matrixId}
            label={label}
            required={required}
          >
            <Checkbox.Group
              aria-describedby={
                fieldState.error
                  ? `${matrixId}-error`
                  : hint
                    ? `${matrixId}-hint`
                    : undefined
              }
              aria-invalid={fieldState.invalid}
              aria-labelledby={label ? `${matrixId}-label` : undefined}
              aria-required={required}
              className="block w-full"
              disabled={disabled}
              name={field.name}
              onChange={(values: string[]) => field.onChange(values)}
              value={[...selectedValues]}
            >
              <div
                className="overflow-x-auto rounded-xl border border-line"
                onBlurCapture={field.onBlur}
              >
                <table
                  className={`w-full table-fixed text-left text-sm ${
                    columns.length > 1 ? "min-w-[42rem]" : "min-w-[28rem]"
                  }`}
                >
                  <caption className="sr-only">
                    Select positions and compare estimated points by scoring
                    criterion.
                  </caption>
                  <thead>
                    <tr>
                      <th
                        className="w-40 border-b border-line bg-panel-muted px-4 py-4 align-top font-semibold text-ink"
                        scope="col"
                      >
                        Scoring criterion
                      </th>
                      {columns.map((column) => {
                        const selected = selectedValues.has(column.value);

                        return (
                          <th
                            className={`min-w-48 border-b border-l border-line px-4 py-4 align-top ${
                              selected
                                ? "bg-primary-light/50"
                                : "bg-panel-muted"
                            }`}
                            key={column.value}
                            scope="col"
                          >
                            <Checkbox
                              className="m-0! min-h-11 font-semibold text-ink items-center!"
                              disabled={disabled || column.disabled}
                              value={column.value}
                            >
                              <span className="leading-5">{column.label}</span>
                            </Checkbox>
                            {column.meta && (
                              <div className="mt-2 text-xs font-normal leading-5 text-muted">
                                {column.meta}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key}>
                        <th
                          className="border-b border-line-subtle bg-panel px-4 py-4 align-top font-medium text-ink"
                          scope="row"
                        >
                          {row.label}
                        </th>
                        {columns.map((column, index) => (
                          <td
                            className={`min-w-48 border-b border-l border-line-subtle px-4 py-4 align-top ${
                              selectedValues.has(column.value)
                                ? "bg-primary-light/20"
                                : "bg-panel"
                            }`}
                            key={column.value}
                          >
                            {row.cells[index] ?? "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Checkbox.Group>
          </FieldFrame>
        );
      }}
    />
  );
}
