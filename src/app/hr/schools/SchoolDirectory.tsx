"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Checkbox, message } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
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

const PAGE_SIZE = 10;
const IAD_ROMAN: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV" };
const IAD_OPTIONS = [
  { label: "All IADs", value: "all" },
  { label: "IAD I", value: "1" },
  { label: "IAD II", value: "2" },
  { label: "IAD III", value: "3" },
  { label: "IAD IV", value: "4" },
];

function AssignmentStatus({
  assigned,
  needsReplacement = false,
}: {
  assigned: boolean;
  needsReplacement?: boolean;
}) {
  const isEligibleAssignment = assigned && !needsReplacement;
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
        isEligibleAssignment
          ? "bg-status-ok-bg text-status-ok-fg"
          : "bg-status-warn-bg text-status-warn-fg"
      }`}
    >
      {needsReplacement ? "Replace evaluator" : assigned ? "Assigned" : "Needs evaluator"}
    </span>
  );
}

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
  const eligibleEvaluators = evaluators.filter(
    (evaluator) => evaluator.work_school_id === school.school_id,
  );
  const initialEvaluatorId = school.evaluator_id === null
    ? UNASSIGNED_SCHOOL_EVALUATOR
    : eligibleEvaluators.some(
        (evaluator) => evaluator.evaluator_id === school.evaluator_id,
      )
      ? school.evaluator_id
      : "";
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<SchoolAssignmentValues>({
    resolver: yupResolver(schoolAssignmentSchema),
    defaultValues: {
      schoolId: school.school_id,
      evaluatorId: initialEvaluatorId,
    },
  });
  const selectedEvaluatorId = useWatch({ control, name: "evaluatorId" });
  const hasChanges = selectedEvaluatorId !== initialEvaluatorId;

  useEffect(() => {
    reset({
      schoolId: school.school_id,
      evaluatorId: initialEvaluatorId,
    });
  }, [initialEvaluatorId, reset, school.school_id]);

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

  const undo = () => {
    reset({ schoolId: school.school_id, evaluatorId: initialEvaluatorId });
  };

  return (
    <form className="flex min-w-[320px] items-center gap-2" onSubmit={submit}>
      <FormSelect
        control={control}
        label={`Evaluator for ${school.name}`}
        name="evaluatorId"
        options={[
          { label: "Unassigned", value: UNASSIGNED_SCHOOL_EVALUATOR },
          ...eligibleEvaluators.map((evaluator) => ({
            label: evaluator.email,
            value: evaluator.evaluator_id,
          })),
        ]}
        placeholder={eligibleEvaluators.length ? "Select evaluator..." : "No eligible teachers"}
        required
        visuallyHiddenLabel
        showSearch
        optionFilterProp="label"
      />
      {hasChanges ? (
        <>
          <Button
            className="min-h-9 shrink-0 rounded-md px-3 text-sm"
            loading={isSubmitting}
            type="submit"
          >
            Save
          </Button>
          <Button
            className="min-h-9 shrink-0 px-2 text-sm"
            disabled={isSubmitting}
            onClick={undo}
            type="button"
            variant="ghost"
          >
            Undo
          </Button>
        </>
      ) : (
        <AssignmentStatus
          assigned={Boolean(school.evaluator_id)}
          needsReplacement={Boolean(school.evaluator_id) && !initialEvaluatorId}
        />
      )}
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
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [page, setPage] = useState(1);
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [isBulkUnassigning, setIsBulkUnassigning] = useState(false);
  const resetPagination = () => {
    setPage(1);
    setSelectedSchoolIds([]);
  };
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
    () => iad === "all"
      ? schools
      : schools.filter((school) => String(school.iad) === iad),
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
      return matchesDistrict && matchesCoverage
        && (!normalizedSearch || searchText.includes(normalizedSearch));
    });
  }, [availableSchools, coverage, district, search]);

  const unassignedCount = schools.filter((school) => !school.evaluator_id).length;
  const totalPages = Math.max(1, Math.ceil(filteredSchools.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageSchools = filteredSchools.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const pageSchoolIds = pageSchools.map((school) => school.school_id);
  const selectedOnPage = pageSchoolIds.filter((id) => selectedSchoolIds.includes(id));
  const allPageSchoolsSelected = pageSchoolIds.length > 0
    && selectedOnPage.length === pageSchoolIds.length;

  const showAssignmentResult = (result: AssignmentResult) => {
    if (result.success) {
      messageApi.success(result.message);
    } else {
      messageApi.error(result.message);
    }
  };

  const togglePageSelection = (checked: boolean) => {
    setSelectedSchoolIds((current) => checked ? pageSchoolIds : current.filter(
      (id) => !pageSchoolIds.includes(id),
    ));
  };

  const unassignSelectedSchools = async () => {
    if (isBulkUnassigning || selectedSchoolIds.length === 0) return;
    setIsBulkUnassigning(true);
    const results: Array<{ schoolId: string; result: AssignmentResult }> = [];
    for (const schoolId of selectedSchoolIds) {
      try {
        results.push({
          schoolId,
          result: await assignSchoolEvaluator({
            schoolId,
            evaluatorId: UNASSIGNED_SCHOOL_EVALUATOR,
          }),
        });
      } catch {
        results.push({
          schoolId,
          result: {
            success: false,
            message: "An assignment could not be saved. Refresh and try again.",
          },
        });
      }
    }

    const failed = results.filter(({ result }) => !result.success);
    const succeeded = results.length - failed.length;
    if (succeeded > 0) router.refresh();
    if (failed.length) {
      messageApi.error(
        `${succeeded} unassigned; ${failed.length} failed. ${failed[0]?.result.message ?? "Refresh and try again."}`,
      );
      setSelectedSchoolIds(failed.map(({ schoolId }) => schoolId));
    } else {
      messageApi.success(`Evaluator removed from ${succeeded} ${succeeded === 1 ? "school" : "schools"}.`);
      setSelectedSchoolIds([]);
    }
    setIsBulkUnassigning(false);
  };

  const changePage = (nextPage: number) => {
    setPage(Math.max(1, Math.min(totalPages, nextPage)));
    setSelectedSchoolIds([]);
  };

  return (
    <>
      {contextHolder}
      <section className="space-y-5">
        <div className="grid gap-3 rounded-lg border border-line bg-panel p-4 sm:grid-cols-2 xl:grid-cols-4">
          <FormSelect
            control={control}
            label="IAD"
            name="iad"
            onValueChange={resetPagination}
            options={IAD_OPTIONS}
          />
          <FormSelect
            control={control}
            label="District"
            name="district"
            options={[
              { label: "All districts", value: "all" },
              ...districts.map((name) => ({ label: name, value: name })),
            ]}
            onValueChange={resetPagination}
            showSearch
            optionFilterProp="label"
          />
          <FormSelect
            control={control}
            label="Evaluator coverage"
            name="coverage"
            onValueChange={resetPagination}
            options={[
              { label: "All schools", value: "all" },
              { label: "Needs evaluator", value: "unassigned" },
              { label: "Evaluator assigned", value: "assigned" },
            ]}
          />
          <FormInput
            control={control}
            label="Search schools"
            name="search"
            onValueChange={resetPagination}
            placeholder="School, code, district, evaluator"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-sm text-muted">
            Showing <span className="font-semibold text-ink">{filteredSchools.length}</span> of {schools.length} schools
          </p>
          <span className="rounded-full bg-status-warn-bg px-2.5 py-1 text-xs font-medium text-status-warn-fg">
            {unassignedCount} need an evaluator
          </span>
        </div>

        {selectedSchoolIds.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-primary/20 bg-primary-light/40 p-4">
            <div className="mr-auto self-center">
              <p className="text-sm font-semibold text-ink">
                {selectedSchoolIds.length} {selectedSchoolIds.length === 1 ? "school" : "schools"} selected on this page
              </p>
              <p className="mt-1 text-xs text-muted">
                Assign evaluators from each school’s individual list. This bulk action only unassigns.
              </p>
            </div>
            <Button
              className="min-h-11"
              loading={isBulkUnassigning}
              onClick={() => void unassignSelectedSchools()}
              type="button"
            >
              Unassign selected
            </Button>
            <Button
              className="min-h-11"
              disabled={isBulkUnassigning}
              onClick={() => setSelectedSchoolIds([])}
              type="button"
              variant="bordered"
            >
              Clear selection
            </Button>
          </div>
        )}

        {filteredSchools.length === 0 ? (
          <EmptyState
            className="rounded-lg border border-line bg-panel"
            description="Try another IAD, district, or search term."
            title="No schools match these filters"
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-panel">
            <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
              <thead className="bg-panel-muted text-xs font-medium text-muted">
                <tr>
                  <th className="w-12 px-4 py-3" scope="col">
                    <Checkbox
                      aria-label="Select all schools on this page"
                      checked={allPageSchoolsSelected}
                      indeterminate={selectedOnPage.length > 0 && !allPageSchoolsSelected}
                      onChange={(event) => togglePageSelection(event.target.checked)}
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">School</th>
                  <th className="px-4 py-3 font-semibold" scope="col">IAD / district</th>
                  <th className="px-4 py-3 font-semibold" scope="col">Level</th>
                  <th className="px-4 py-3 font-semibold" scope="col">Evaluator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {pageSchools.map((school) => {
                  const selected = selectedSchoolIds.includes(school.school_id);
                  return (
                    <tr
                      className={selected ? "bg-primary-light/50" : "hover:bg-panel-muted/50"}
                      key={school.school_id}
                    >
                      <td className="px-4 py-3">
                        <Checkbox
                          aria-label={`Select ${school.name}`}
                          checked={selected}
                          onChange={(event) => setSelectedSchoolIds((current) =>
                            event.target.checked
                              ? [...current, school.school_id]
                              : current.filter((id) => id !== school.school_id),
                          )}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{school.name}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          ID {school.school_code ?? "Not recorded"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">IAD {IAD_ROMAN[school.iad] ?? school.iad}</p>
                        <p className="mt-0.5 text-xs text-muted">{school.district}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{school.level}</p>
                        <p className="mt-0.5 text-xs text-muted">{school.sector}</p>
                      </td>
                      <td className="px-4 py-3">
                        <SchoolAssignmentEditor
                          evaluators={evaluators}
                          onResult={showAssignmentResult}
                          school={school}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="border-t border-line-subtle px-4 py-3" colSpan={5}>
                    <nav
                      aria-label="School directory pages"
                      className="flex items-center justify-between gap-3"
                    >
                      <p className="text-sm text-muted">
                        Page {currentPage} of {totalPages}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          className="min-h-10 px-4 text-sm"
                          disabled={currentPage <= 1}
                          onClick={() => changePage(currentPage - 1)}
                          type="button"
                          variant="bordered"
                        >
                          Previous
                        </Button>
                        <Button
                          className="min-h-10 px-4 text-sm"
                          disabled={currentPage >= totalPages}
                          onClick={() => changePage(currentPage + 1)}
                          type="button"
                          variant="bordered"
                        >
                          Next
                        </Button>
                      </div>
                    </nav>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
