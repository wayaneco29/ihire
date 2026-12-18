"use client";

import { useId, useState } from "react";
import {
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type Resolver,
} from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, Drawer } from "antd";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import type { EducationLevel, ScoringRule } from "@/types/scoring";
import {
  isAutomaticCriterion,
  levelDescription,
  nextScoringBands,
  previewScore,
} from "@/utils/scoring";
import {
  scoringFormSchema,
  automaticBandsError,
  scoringPublicationError,
  type ScoringFormValues,
} from "@/utils/scoring-schema";

function RuleFields({
  control,
  index,
  educationLevels,
  track,
}: {
  control: Control<ScoringFormValues>;
  index: number;
  educationLevels: EducationLevel[];
  track: "teaching" | "non-teaching";
}) {
  const rule = useWatch({ control, name: `rules.${index}` });
  const { fields, replace, remove } = useFieldArray({
    control,
    name: `rules.${index}.bands`,
  });
  const automatic = isAutomaticCriterion(rule.criterion_key, track);
  const numericRule = {
    ...rule,
    points: Number(rule.points),
    minimum_level:
      rule.minimum_level === null || String(rule.minimum_level) === ""
        ? null
        : Number(rule.minimum_level),
    bands: rule.bands.map((band) => ({
      threshold: Number(band.threshold),
      points: Number(band.points),
    })),
  };
  const nextBands = nextScoringBands(numericRule.bands, numericRule.points);

  return (
    <section className="space-y-3 rounded-xl border border-line p-4">
      <h3 className="font-semibold text-ink">{rule.title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormInput
          control={control}
          label="Maximum points"
          max={100}
          min={0}
          name={`rules.${index}.points`}
          onFocus={(event) => event.currentTarget.select()}
          required
          step="0.01"
          type="number"
        />
        {automatic && (
          <FormSelect
            allowClear
            control={control}
            label={`Minimum ${rule.title} level`}
            name={`rules.${index}.minimum_level`}
            options={Array.from({ length: 31 }, (_, i) => ({
              value: i + 1,
              label: `Level ${i + 1} · ${
                rule.criterion_key === "EDUCATION"
                  ? (educationLevels.find(
                      (education) => education.qualification_level === i + 1,
                    )?.description ?? "Education")
                  : levelDescription(rule.criterion_key, i + 1)
              }`,
            }))}
          />
        )}
      </div>

      {automatic && (
        <>
          <details className="rounded-md border border-line-subtle px-3">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium text-primary">
              <span>{rule.title} comparison bands</span>
              <span className="text-xs font-normal text-muted">
                {fields.length} {fields.length === 1 ? "band" : "bands"}
              </span>
            </summary>
            <div className="space-y-3 pb-3">
              {fields.map((field, bandIndex) => (
                <div
                  className="grid grid-cols-[1fr_1fr_auto] items-end gap-3"
                  key={field.id}
                >
                  <FormInput
                    control={control}
                    label="Applicant level threshold"
                    max={61}
                    min={0}
                    name={`rules.${index}.bands.${bandIndex}.threshold`}
                    required
                    step={1}
                    type="number"
                  />
                  <FormInput
                    control={control}
                    label="Awarded points"
                    max={100}
                    min={0}
                    name={`rules.${index}.bands.${bandIndex}.points`}
                    onFocus={(event) => event.currentTarget.select()}
                    required
                    step="0.01"
                    type="number"
                  />
                  <Button
                    aria-label={`Remove ${rule.title} band ${bandIndex + 1}`}
                    disabled={bandIndex === 0}
                    onClick={() => remove(bandIndex)}
                    variant="bordered"
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button
                disabled={fields.length >= 32 || !nextBands}
                onClick={() => nextBands && replace(nextBands)}
                variant="bordered"
              >
                Add band
              </Button>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary">
                  Preview all applicant levels
                </summary>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  {Array.from({ length: 31 }, (_, i) => (
                    <span key={i}>
                      Level {i + 1}:{" "}
                      {previewScore(numericRule, i + 1) ?? "Not scored"} /{" "}
                      {numericRule.points}
                    </span>
                  ))}
                </div>
              </details>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

export function ScoringProfileEditor({
  title,
  rules,
  educationLevels = [],
  onSave,
  requireComplete = false,
  disabled = false,
  label = "Edit scoring rules",
  track = "teaching",
}: {
  title: string;
  rules: ScoringRule[];
  educationLevels?: EducationLevel[];
  requireComplete?: boolean;
  disabled?: boolean;
  label?: string;
  track?: "teaching" | "non-teaching";
  onSave: (rules: ScoringRule[]) => Promise<{
    success: boolean;
    message: string;
  }>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const form = useForm<ScoringFormValues>({
    resolver: yupResolver(scoringFormSchema) as Resolver<ScoringFormValues>,
    defaultValues: { rules },
  });
  const watched = useWatch({ control: form.control, name: "rules" });
  const total = watched.reduce(
    (sum, rule) => sum + (Number(rule.points) || 0),
    0,
  );
  const totalHundredths = Math.round(total * 100);
  const totalIsComplete = totalHundredths === 10_000;
  const totalIsOverLimit = totalHundredths > 10_000;
  const remainingPoints = Math.max(0, (10_000 - totalHundredths) / 100);
  const excessPoints = Math.max(0, (totalHundredths - 10_000) / 100);
  const progressValue = Math.min(100, Math.max(0, total));

  return (
    <>
      <Button
        disabled={disabled}
        onClick={() => {
          form.reset({ rules });
          setError(null);
          setOpen(true);
        }}
        variant="bordered"
      >
        {label}
      </Button>
      <Drawer
        destroyOnHidden
        onClose={() => {
          if (!form.formState.isSubmitting) setOpen(false);
        }}
        open={open}
        placement="right"
        title={title}
        width={850}
        classNames={{ body: "overscroll-contain" }}
        footer={
          <div className="space-y-3">
            {error && <Alert message={error} type="error" />}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line-subtle bg-panel-muted px-4 py-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Profile total
                </p>
                <p
                  aria-live="polite"
                  className="mt-0.5 text-lg font-bold tabular-nums text-ink"
                >
                  {total.toFixed(2)}{" "}
                  <span className="text-sm font-medium text-muted">
                    / 100 points
                  </span>
                </p>
              </div>
              <div className="min-w-40 flex-1 sm:max-w-64">
                <div
                  aria-label="Profile points allocated"
                  aria-valuemax={100}
                  aria-valuemin={0}
                  aria-valuenow={progressValue}
                  aria-valuetext={`${total.toFixed(2)} of 100 points`}
                  className="h-2 overflow-hidden rounded-full bg-panel"
                  role="progressbar"
                >
                  <div
                    className={`h-full rounded-full transition-[width] ${
                      totalIsOverLimit ? "bg-danger" : "bg-primary"
                    }`}
                    style={{ width: `${progressValue}%` }}
                  />
                </div>
                <p
                  aria-live="polite"
                  className={`mt-1 text-xs font-medium ${
                    totalIsComplete
                      ? "text-status-ok-fg"
                      : totalIsOverLimit
                        ? "text-danger"
                        : "text-muted"
                  }`}
                >
                  {totalIsComplete
                    ? "All points allocated"
                    : totalIsOverLimit
                      ? `${excessPoints.toFixed(2)} points over the limit`
                      : `${remainingPoints.toFixed(2)} points remaining`}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <Button
                disabled={form.formState.isSubmitting}
                onClick={() => setOpen(false)}
                variant="bordered"
              >
                Cancel
              </Button>
              <Button
                disabled={
                  form.formState.isSubmitting ||
                  (requireComplete && !totalIsComplete)
                }
                form={formId}
                loading={form.formState.isSubmitting}
                type="submit"
                variant="filled"
              >
                Save scoring rules
              </Button>
            </div>
          </div>
        }
      >
        <form
          id={formId}
          className="space-y-5"
          onSubmit={form.handleSubmit(
            async (values) => {
              setError(null);
              const issue = requireComplete
                ? scoringPublicationError(values.rules, track)
                : null;
              if (issue) {
                setError(issue);
                return;
              }
              try {
                const result = await onSave(values.rules);
                if (result.success) setOpen(false);
                else setError(result.message);
              } catch {
                setError("Scoring rules could not be saved. Try again.");
              }
            },
            () =>
              setError(
                  automaticBandsError(form.getValues("rules"), track) ??
                "Check the scoring rules: use ascending bands, points within each maximum, and a total of 100.",
              ),
          )}
        >
          {rules.map((rule, index) => (
              <RuleFields
              control={form.control}
              educationLevels={educationLevels}
              track={track}
              index={index}
              key={rule.criterion_id}
            />
          ))}
        </form>
      </Drawer>
    </>
  );
}
