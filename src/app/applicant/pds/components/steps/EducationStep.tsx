"use client";

import { useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { yupResolver } from "@hookform/resolvers/yup";
import {
  useForm,
  useFieldArray,
  useWatch,
  type Control,
  type Resolver,
  type UseFormSetValue,
  type FieldErrors,
} from "react-hook-form";
import { Button } from "@/components/ui/Button";
import {
  FormCheckbox,
  FormInput,
  FormSelect,
  FormYearPicker,
} from "@/components/form";
import {
  EDUCATION_LEVEL_OPTIONS,
  GRADUATE_DEGREE_TYPE_OPTIONS,
} from "@/constants/pds-options";
import type { Json } from "@/types/database";
import { savePdsEducationStep } from "../../actions/steps-one-three";
import { usePdsStepAutosave } from "../../hooks/usePdsStepAutosave";
import { pdsStepThreeSchema, type PdsStepThreeValues } from "../../schema";
import {
  createEmptyEducationRow,
  createStepThreeDefaults,
} from "./step-three-defaults";
import { PdsSectionCard } from "../PdsSectionCard";
import { PdsStepFooter } from "../PdsStepFooter";
import { predictEducationEndYear } from "@/utils/predict-education-end-year";

function validationMessages(errors: unknown): string[] {
  if (!errors || typeof errors !== "object") return [];
  const record = errors as Record<string, unknown>;
  return [
    ...(typeof record.message === "string" ? [record.message] : []),
    ...Object.entries(record).flatMap(([key, value]) =>
      ["message", "type", "types", "ref"].includes(key) ? [] : validationMessages(value),
    ),
  ];
}

type Props = {
  draftData: Json;
  onBack: () => void;
  onCompleted: (nextStep: number, stepData: Json) => void;
  pdsVersionId: string;
};

function EducationFields({
  control,
  index,
  graduateStudies = false,
  setValue,
}: {
  control: Control<PdsStepThreeValues>;
  index: number;
  graduateStudies?: boolean;
  setValue: UseFormSetValue<PdsStepThreeValues>;
}) {
  const level = useWatch({ control, name: `education.${index}.level` });
  const degreeCompleted = useWatch({
    control,
    name: `education.${index}.graduate_degree_completed`,
  });

  return (
    <div className="space-y-2.5">
      {graduateStudies && (
        <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
          <div className="col-span-1 sm:col-span-2">
            <FormCheckbox
              control={control}
              label="I completed this degree"
              name={`education.${index}.graduate_degree_completed`}
            />
          </div>
          <div className="col-span-1 sm:col-span-2 grid grid-cols-1 gap-y-2.5 gap-x-4 sm:grid-cols-2">
            <div className="col-span-1">
              <FormSelect
                control={control}
                label="Graduate degree type"
                name={`education.${index}.graduate_degree_type`}
                options={[...GRADUATE_DEGREE_TYPE_OPTIONS]}
                placeholder="Choose degree type"
                required
              />
            </div>
            <div className="col-span-1">
              <FormInput
                control={control}
                hint="Enter the total graduate units earned."
                label="Current units earned"
                min={0}
                name={`education.${index}.graduate_units_earned`}
                required={degreeCompleted === false}
                type="number"
              />
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        <FormInput
          control={control}
          label="Name of school"
          name={`education.${index}.school_name`}
        />
        <FormInput
          control={control}
          label="Degree or course"
          name={`education.${index}.degree_course`}
        />
      </div>
      <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        <FormYearPicker
          control={control}
          label="Period from (year)"
          maxYear={new Date().getFullYear()}
          minYear={1900}
          name={`education.${index}.period_from`}
          onValueChange={(year) =>
            setValue(
              `education.${index}.period_to`,
              predictEducationEndYear(level, year),
              { shouldDirty: true, shouldValidate: true },
            )
          }
        />
        <FormYearPicker
          control={control}
          label="Period to (year)"
          maxYear={new Date().getFullYear() + 6}
          minYear={1900}
          name={`education.${index}.period_to`}
        />
      </div>
      {level === "COLLEGE" && (
        <FormCheckbox
          control={control}
          label="I completed this degree"
          name={`education.${index}.college_degree_completed`}
        />
      )}
      <FormYearPicker
        control={control}
        label="Year graduated (if applicable)"
        maxYear={new Date().getFullYear()}
        minYear={1900}
        name={`education.${index}.year_graduated`}
      />
      {!graduateStudies && (
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <FormInput
            control={control}
            label="Highest level or units earned"
            name={`education.${index}.highest_level_units_earned`}
          />
          <FormInput
            control={control}
            label="Scholarship or honors received"
            name={`education.${index}.honors_received`}
          />
        </div>
      )}
      {graduateStudies && (
        <FormInput
          control={control}
          label="Scholarship or honors received"
          name={`education.${index}.honors_received`}
        />
      )}
    </div>
  );
}

export function EducationStep({
  draftData,
  onBack,
  onCompleted,
  pdsVersionId,
}: Props) {
  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { isSubmitting, errors, submitCount },
  } = useForm<PdsStepThreeValues>({
    defaultValues: createStepThreeDefaults(draftData),
    mode: "onChange",
    resolver: yupResolver(pdsStepThreeSchema) as Resolver<PdsStepThreeValues>,
  });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "education",
  });
  const fixedEducationOptions = EDUCATION_LEVEL_OPTIONS.filter(
    ({ value }) => value !== "GRADUATE_STUDIES",
  );
  const graduateStudyIndexes = fields
    .map((field, index) => ({ field, index }))
    .filter(({ field }) => field.level === "GRADUATE_STUDIES");
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [openLevel, setOpenLevel] = useState<string | null>("ELEMENTARY");
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const values = useWatch({ control });
  const educationValues = values.education ?? [];
  const errorMessages = [...new Set(validationMessages(errors))];

  function showValidationErrors(invalid: FieldErrors<PdsStepThreeValues>) {
    setSubmitMessage(null);
    const firstInvalidIndex = getValues("education").findIndex((_, index) =>
      validationMessages(invalid.education?.[index]).length > 0,
    );
    if (firstInvalidIndex >= 0) {
      setOpenLevel(getValues(`education.${firstInvalidIndex}.level`));
    } else {
      setOpenLevel("ELEMENTARY");
    }
    requestAnimationFrame(() => {
      errorSummaryRef.current?.focus();
      errorSummaryRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  const autosave = usePdsStepAutosave(
    pdsVersionId,
    3,
    values as unknown as Record<string, unknown>,
  );

  async function submitStep(valuesToSave: PdsStepThreeValues) {
    setSubmitMessage(null);
    const result = await savePdsEducationStep(pdsVersionId, valuesToSave);
    if (!result.success) {
      setSubmitMessage(result.message);
      return;
    }
    onCompleted(
      result.currentStep,
      JSON.parse(JSON.stringify(valuesToSave)) as Json,
    );
  }

  return (
    <form className="space-y-7" onSubmit={(event) => { void handleSubmit(submitStep, showValidationErrors)(event); }} noValidate>
      {submitCount > 0 && errorMessages.length > 0 && (
        <div ref={errorSummaryRef} tabIndex={-1} role="alert" className="scroll-mt-24 rounded-lg border border-danger/30 bg-danger/5 p-4 outline-none focus-visible:ring-2 focus-visible:ring-danger">
          <h3 className="font-semibold text-danger">Check your educational background before continuing</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-danger">
            {errorMessages.map((message) => <li key={message}>{message}</li>)}
          </ul>
        </div>
      )}
      <div className="space-y-3">
        {fixedEducationOptions.map(({ label, value }, index) => {
          const row = educationValues[index];
          const title = value === "SECONDARY" ? "High school" : label;
          const period =
            row?.period_from != null || row?.period_to != null
              ? `${row.period_from ?? "?"}–${row.period_to ?? "?"}`
              : null;
          const subtitle = [row?.school_name, period]
            .filter(Boolean)
            .join(" · ");
          const hasDetails = Boolean(
            row &&
            (row.school_name ||
              row.degree_course ||
              row.period_from != null ||
              row.period_to != null ||
              row.year_graduated != null ||
              row.college_degree_completed === true ||
              row.highest_level_units_earned ||
              row.honors_received),
          );

          return (
            <PdsSectionCard
              aria-label={`${title} education`}
              contentClassName="border-t border-line-subtle gap-x-4! gap-y-2.5 p-4 sm:p-5"
              contentId={`education-${value.toLowerCase()}-content`}
              contentPadding={false}
              className="relative z-10"
              header={
                <Button
                  aria-controls={`education-${value.toLowerCase()}-content`}
                  aria-expanded={openLevel === value}
                  className="flex min-h-[4.5rem] w-full cursor-pointer items-center justify-between! gap-3 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary active:!transform-none sm:px-5"
                  onClick={() =>
                    setOpenLevel((current) =>
                      current === value ? null : value,
                    )
                  }
                  type="button"
                  variant="unstyled"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-primary-dark sm:text-base">
                      {title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted sm:text-sm">
                      {subtitle || "Add school and years attended"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {validationMessages(errors.education?.[index]).length > 0 && <span className="text-xs font-semibold text-danger">Needs attention</span>}
                    <span className="rounded-full border border-line bg-panel-muted px-2.5 py-1 text-xs font-medium text-muted">
                      {hasDetails ? "In progress" : "Not started"}
                    </span>
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={`size-4 text-muted transition-transform ${
                        openLevel === value ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </Button>
              }
              headerClassName="p-0 bg-primary-light"
              key={value}
            >
              {openLevel === value ? (
                <>
                  <EducationFields
                    control={control}
                    index={index}
                    setValue={setValue}
                  />
                </>
              ) : null}
            </PdsSectionCard>
          );
        })}
      </div>

      <section
        aria-label="Graduate studies"
        className="rounded-lg border border-dashed border-line-strong px-4 py-4 sm:px-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-primary-dark sm:text-base">
              Graduate studies
            </h3>
            <p className="mt-1 text-sm text-muted">
              Add one entry for each master’s or doctoral program.
            </p>
          </div>
          <Button
            type="button"
            disabled={graduateStudyIndexes.length >= 20}
            onClick={() => append(createEmptyEducationRow("GRADUATE_STUDIES"))}
            variant="bordered"
          >
            Add graduate study
          </Button>
        </div>
        <div className="mt-4 space-y-3">
          {graduateStudyIndexes.map(({ field, index }, graduateIndex) => (
            <PdsSectionCard
              aria-label={`Graduate study ${graduateIndex + 1}`}
              contentClassName="px-4 pb-4 pt-0 sm:px-5 sm:pb-5"
              contentPadding={false}
              header={
                <div className="mb-4 flex items-center justify-between gap-3 border-b border-line-subtle px-4 py-3 sm:px-5 bg-primary-light">
                  <h4 className="text-sm font-semibold text-ink">
                    Graduate study {graduateIndex + 1}
                  </h4>
                  <Button
                    className="text-danger! enabled:hover:bg-danger/10!"
                    onClick={() => remove(index)}
                    type="button"
                    variant="ghost"
                  >
                    Remove
                  </Button>
                </div>
              }
              key={field.id}
            >
              <div className="grid grid-cols-1 gap-x-4">
                <EducationFields
                  control={control}
                  setValue={setValue}
                  graduateStudies
                  index={index}
                />
              </div>
            </PdsSectionCard>
          ))}
        </div>
      </section>

      <PdsStepFooter
        isFirstStep={false}
        isSubmitting={isSubmitting}
        onBack={onBack}
        status={
          autosave.status === "saving"
            ? "Saving draft…"
            : autosave.status === "saved"
              ? "Saved just now."
              : (autosave.message ?? "Draft autosave is on.")
        }
        submitMessage={submitMessage ?? (submitCount > 0 && errorMessages.length > 0
          ? "Please correct the educational background errors shown above."
          : null)}
      />
    </form>
  );
}
