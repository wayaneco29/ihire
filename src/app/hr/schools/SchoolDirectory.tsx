"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { message, Tag } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import type { PublicViews } from "@/types/database-views";
import { assignSchoolEvaluator } from "./actions";
import {
  schoolAssignmentSchema,
  schoolDirectoryFilterSchema,
  UNASSIGNED_SCHOOL_EVALUATOR,
  type SchoolAssignmentValues,
  type SchoolDirectoryFilterValues,
} from "./schema";

type School = PublicViews["v_hr_school_directory"]["Row"];
type Evaluator = PublicViews["v_hr_school_evaluator_accounts"]["Row"];
type AssignmentResult = Awaited<ReturnType<typeof assignSchoolEvaluator>>;
const IAD_ROMAN: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV" };

const IAD_OPTIONS = [
  { label: "All IADs", value: "all" },
  { label: "IAD I", value: "1" },
  { label: "IAD II", value: "2" },
  { label: "IAD III", value: "3" },
  { label: "IAD IV", value: "4" },
];

function SchoolAssignmentEditor({
  school,
  evaluators,
  onResult,
}: {
  school: School;
  evaluators: Evaluator[];
  onResult: (result: AssignmentResult) => void;
}) {
  const router = useRouter();
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<SchoolAssignmentValues>({
    resolver: yupResolver(schoolAssignmentSchema),
    defaultValues: {
      schoolId: school.school_id,
      evaluatorId: school.evaluator_id ?? UNASSIGNED_SCHOOL_EVALUATOR,
    },
  });

  useEffect(() => {
    reset({
      schoolId: school.school_id,
      evaluatorId: school.evaluator_id ?? UNASSIGNED_SCHOOL_EVALUATOR,
    });
  }, [reset, school.evaluator_id, school.school_id]);

  const currentEvaluatorUnavailable = school.evaluator_id !== null
    && !evaluators.some((evaluator) => evaluator.evaluator_id === school.evaluator_id);

  const submit = handleSubmit(async (values) => {
    try {
      const result = await assignSchoolEvaluator(values);
      onResult(result);
      if (result.success) router.refresh();
    } catch {
      onResult({
        success: false,
        message: "The school evaluator assignment could not be saved. Refresh and try again.",
      });
    }
  });

  return (
    <form className="min-w-[260px] space-y-2" onSubmit={submit}>
      <FormSelect
        control={control}
        label={`School evaluator for ${school.name}`}
        name="evaluatorId"
        options={[
          { label: "Unassigned", value: UNASSIGNED_SCHOOL_EVALUATOR },
          ...(currentEvaluatorUnavailable && school.evaluator_id
            ? [{
                label: `${school.evaluator_email ?? "Former evaluator"} (not eligible)`,
                value: school.evaluator_id,
                disabled: true,
              }]
            : []),
          ...evaluators.map((evaluator) => ({
            label: evaluator.email,
            value: evaluator.evaluator_id,
          })),
        ]}
        required
        showSearch
        optionFilterProp="label"
      />
      <Button
        className="w-full"
        disabled={isSubmitting}
        loading={isSubmitting}
        type="submit"
        variant="bordered"
      >
        Save evaluator
      </Button>
    </form>
  );
}

export function SchoolDirectory({
  schools,
  evaluators,
  initialUnassignedOnly = false,
}: {
  schools: School[];
  evaluators: Evaluator[];
  initialUnassignedOnly?: boolean;
}) {
  const [messageApi, contextHolder] = message.useMessage();
  const { control, setValue } = useForm<SchoolDirectoryFilterValues>({
    resolver: yupResolver(schoolDirectoryFilterSchema),
    defaultValues: {
      iad: "all",
      district: "all",
      coverage: initialUnassignedOnly ? "unassigned" : "all",
      search: "",
    },
  });
  const [iad, district, coverage, search] = useWatch({
    control,
    name: ["iad", "district", "coverage", "search"],
  });
  const availableSchools = useMemo(
    () => iad === "all" ? schools : schools.filter((school) => String(school.iad) === iad),
    [iad, schools],
  );
  const districts = useMemo(
    () => [...new Set(availableSchools.map((school) => school.district))].sort(),
    [availableSchools],
  );

  useEffect(() => {
    if (district !== "all" && !districts.includes(district)) {
      setValue("district", "all");
    }
  }, [district, districts, setValue]);

  const filteredSchools = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return availableSchools.filter((school) => {
      const matchesDistrict = district === "all" || school.district === district;
      const matchesCoverage = coverage === "all"
        || (coverage === "unassigned" ? !school.evaluator_id : Boolean(school.evaluator_id));
      const searchText = [
        school.name,
        school.school_code ?? "",
        school.district,
        school.level,
        school.evaluator_email ?? "",
      ].join(" ").toLocaleLowerCase();
      return matchesDistrict && matchesCoverage && (!normalizedSearch || searchText.includes(normalizedSearch));
    });
  }, [availableSchools, coverage, district, search]);
  const unassignedCount = schools.filter((school) => !school.evaluator_id).length;
  const showAssignmentResult = (result: AssignmentResult) => {
    if (result.success) {
      messageApi.success(result.message);
    } else {
      messageApi.error(result.message);
    }
  };

  return (
    <>
      {contextHolder}
      <section className="space-y-5">
        <div className="grid gap-3 rounded-lg border border-line bg-panel p-4 sm:grid-cols-2 xl:grid-cols-4">
          <FormSelect control={control} label="IAD" name="iad" options={IAD_OPTIONS} />
          <FormSelect
            control={control}
            label="District"
            name="district"
            options={[
              { label: "All districts", value: "all" },
              ...districts.map((name) => ({ label: name, value: name })),
            ]}
            showSearch
            optionFilterProp="label"
          />
          <FormSelect
            control={control}
            label="Evaluator coverage"
            name="coverage"
            options={[
              { label: "All schools", value: "all" },
              { label: "Needs evaluator", value: "unassigned" },
              { label: "Evaluator assigned", value: "assigned" },
            ]}
          />
          <FormInput control={control} label="Search schools" name="search" placeholder="School, code, district, evaluator" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-sm text-muted">
            Showing <span className="font-semibold text-ink">{filteredSchools.length}</span> of {schools.length} schools
          </p>
          <Tag color={unassignedCount ? "warning" : "success"}>
            {unassignedCount} need an evaluator
          </Tag>
        </div>

        {filteredSchools.length === 0 ? (
          <div className="rounded-lg border border-line bg-panel p-6 text-sm text-muted">
            No schools match these filters. The current directory contains IAD I only.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-panel">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead className="bg-panel-muted text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">School</th>
                  <th className="px-4 py-3 font-semibold">IAD / District</th>
                  <th className="px-4 py-3 font-semibold">Level / sector</th>
                  <th className="px-4 py-3 font-semibold">Evaluator assignment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredSchools.map((school) => (
                  <tr key={school.school_id} className="align-top">
                    <td className="px-4 py-4">
                      <p className="font-semibold text-ink">{school.name}</p>
                      <p className="mt-1 text-xs text-muted">
                        School ID: {school.school_code ?? "Not provided"}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-ink">
                      <p>IAD {IAD_ROMAN[school.iad] ?? school.iad}</p>
                      <p className="mt-1 text-muted">{school.district}</p>
                    </td>
                    <td className="px-4 py-4 text-ink">
                      <p>{school.level}</p>
                      <p className="mt-1 text-muted">{school.sector}</p>
                    </td>
                    <td className="px-4 py-4">
                      <SchoolAssignmentEditor
                        evaluators={evaluators}
                        onResult={showAssignmentResult}
                        school={school}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
