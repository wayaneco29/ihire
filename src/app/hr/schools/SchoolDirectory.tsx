"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Checkbox, Modal, message } from "antd";
import { useForm, useWatch } from "react-hook-form";
import { FormInput, FormSelect } from "@/components/form";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import type { PublicViews } from "@/types/database-views";
import { assignSchoolHead } from "./actions";
import {
  schoolDirectoryFilterSchema,
  schoolHeadAssignmentSchema,
  UNASSIGNED_SCHOOL_HEAD,
  type SchoolDirectoryFilterValues,
  type SchoolHeadAssignmentValues,
} from "./schema";

type School = PublicViews["v_hr_school_directory"]["Row"];
type SchoolHeadAccount = PublicViews["v_hr_school_head_accounts"]["Row"];
type SchoolStaff = PublicViews["v_hr_school_staff_directory"]["Row"];
type AssignmentResult = Awaited<ReturnType<typeof assignSchoolHead>>;

const PAGE_SIZE = 10;
const IAD_ROMAN: Record<number, string> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
};
const IAD_OPTIONS = [
  { label: "All IADs", value: "all" },
  { label: "IAD I", value: "1" },
  { label: "IAD II", value: "2" },
  { label: "IAD III", value: "3" },
  { label: "IAD IV", value: "4" },
];
const POSITION_ROMAN_RANK: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
};

function positionRank(title: string | null) {
  const normalizedTitle = title?.trim().toLocaleLowerCase() ?? "";
  if (normalizedTitle.startsWith("school head")) return 0;

  const teacherLevel = normalizedTitle.match(
    /^teacher\s+(i|ii|iii|iv|v|vi|vii)$/,
  )?.[1];
  if (teacherLevel) return POSITION_ROMAN_RANK[teacherLevel.toUpperCase()];

  const masterTeacherLevel = normalizedTitle.match(
    /^master teacher\s+(i|ii|iii|iv|v)$/,
  )?.[1];
  if (masterTeacherLevel) {
    return 10 + POSITION_ROMAN_RANK[masterTeacherLevel.toUpperCase()];
  }

  return 100;
}

function getSchoolStaff(school: School, staff: SchoolStaff[]) {
  return [...staff].sort((left, right) => {
    const leftIsSchoolHead = left.staff_id === school.school_head_id;
    const rightIsSchoolHead = right.staff_id === school.school_head_id;
    if (leftIsSchoolHead !== rightIsSchoolHead) {
      return leftIsSchoolHead ? -1 : 1;
    }

    const positionDifference =
      positionRank(left.current_position_title) -
      positionRank(right.current_position_title);
    if (positionDifference !== 0) return positionDifference;

    const titleDifference = (left.current_position_title ?? "").localeCompare(
      right.current_position_title ?? "",
    );
    if (titleDifference !== 0) return titleDifference;

    return (left.staff_display_name ?? left.email).localeCompare(
      right.staff_display_name ?? right.email,
    );
  });
}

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
      {needsReplacement
        ? "Replace School Head"
        : assigned
          ? "Assigned"
          : "Needs School Head"}
    </span>
  );
}

function SchoolHeadAssignmentEditor({
  school,
  accounts,
  onResult,
}: {
  school: School;
  accounts: SchoolHeadAccount[];
  onResult: (result: AssignmentResult) => void;
}) {
  const router = useRouter();
  const eligibleHeads = accounts.filter(
    (account) => account.work_school_id === school.school_id,
  );
  const initialHeadId =
    school.school_head_id === null
      ? UNASSIGNED_SCHOOL_HEAD
      : eligibleHeads.some(
            (account) => account.head_id === school.school_head_id,
          )
        ? school.school_head_id
        : "";
  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<SchoolHeadAssignmentValues>({
    resolver: yupResolver(schoolHeadAssignmentSchema),
    defaultValues: {
      schoolId: school.school_id,
      headId: initialHeadId,
    },
  });
  const selectedHeadId = useWatch({ control, name: "headId" });
  const hasChanges = selectedHeadId !== initialHeadId;

  useEffect(() => {
    reset({ schoolId: school.school_id, headId: initialHeadId });
  }, [initialHeadId, reset, school.school_id]);

  const submit = handleSubmit(async (values) => {
    try {
      const result = await assignSchoolHead(values);
      onResult(result);
      if (result.success) router.refresh();
    } catch {
      onResult({
        success: false,
        message:
          "The School Head assignment could not be saved. Refresh and try again.",
      });
    }
  });

  const undo = () =>
    reset({ schoolId: school.school_id, headId: initialHeadId });

  return (
    <form className="flex min-w-[320px] items-center gap-2" onSubmit={submit}>
      <FormSelect
        control={control}
        label={`School Head for ${school.name}`}
        name="headId"
        options={[
          { label: "Unassigned", value: UNASSIGNED_SCHOOL_HEAD },
          ...eligibleHeads.map((account) => ({
            label: `${account.staff_display_name || account.email} · ${account.email}`,
            value: account.head_id,
          })),
        ]}
        placeholder={
          eligibleHeads.length ? "Select School Head..." : "No eligible staff"
        }
        required
        visuallyHiddenLabel
        showSearch
        optionFilterProp="label"
      />
      {hasChanges ? (
        <>
          <Button
            className="min-h-9 shrink-0 rounded-md px-3 text-sm"
            disabled={
              isSubmitting ||
              (!school.is_active && selectedHeadId !== UNASSIGNED_SCHOOL_HEAD)
            }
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
          assigned={Boolean(school.school_head_id)}
          needsReplacement={Boolean(school.school_head_id) && !initialHeadId}
        />
      )}
    </form>
  );
}

export function SchoolDirectory({
  schools,
  accounts,
  staff,
  initialUnassignedOnly = false,
}: {
  schools: School[];
  accounts: SchoolHeadAccount[];
  staff: SchoolStaff[];
  initialUnassignedOnly?: boolean;
}) {
  const router = useRouter();
  const [messageApi, contextHolder] = message.useMessage();
  const [page, setPage] = useState(1);
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [staffSchoolId, setStaffSchoolId] = useState<string | null>(null);
  const [isBulkUnassigning, setIsBulkUnassigning] = useState(false);
  const resetPagination = () => {
    setPage(1);
    setSelectedSchoolIds([]);
    setStaffSchoolId(null);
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
    () =>
      iad === "all"
        ? schools
        : schools.filter((school) => String(school.iad) === iad),
    [iad, schools],
  );
  const districts = useMemo(
    () =>
      [...new Set(availableSchools.map((school) => school.district))].sort(),
    [availableSchools],
  );
  const staffBySchool = useMemo(() => {
    const groupedStaff = new Map<string, SchoolStaff[]>();
    for (const account of staff) {
      if (!account.work_school_id) continue;
      const schoolStaff = groupedStaff.get(account.work_school_id) ?? [];
      schoolStaff.push(account);
      groupedStaff.set(account.work_school_id, schoolStaff);
    }
    return groupedStaff;
  }, [staff]);

  useEffect(() => {
    if (district !== "all" && !districts.includes(district)) {
      setValue("district", "all");
    }
  }, [district, districts, setValue]);

  const filteredSchools = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return availableSchools.filter((school) => {
      const matchesDistrict =
        district === "all" || school.district === district;
      const matchesCoverage =
        coverage === "all" ||
        (coverage === "unassigned"
          ? !school.school_head_id
          : Boolean(school.school_head_id));
      const searchText = [
        school.name,
        school.school_code ?? "",
        school.district,
        school.level,
        school.school_head_name ?? "",
        school.school_head_email ?? "",
        ...(staffBySchool.get(school.school_id) ?? []).flatMap((account) => [
          account.staff_display_name ?? "",
          account.email,
          account.current_position_title ?? "",
        ]),
      ]
        .join(" ")
        .toLocaleLowerCase();
      return (
        matchesDistrict &&
        matchesCoverage &&
        (!normalizedSearch || searchText.includes(normalizedSearch))
      );
    });
  }, [availableSchools, coverage, district, search, staffBySchool]);

  const unassignedCount = schools.filter(
    (school) => !school.school_head_id,
  ).length;
  const totalPages = Math.max(1, Math.ceil(filteredSchools.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageSchools = filteredSchools.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  const pageSchoolIds = pageSchools.map((school) => school.school_id);
  const selectedOnPage = pageSchoolIds.filter((id) =>
    selectedSchoolIds.includes(id),
  );
  const allPageSchoolsSelected =
    pageSchoolIds.length > 0 && selectedOnPage.length === pageSchoolIds.length;

  const showAssignmentResult = (result: AssignmentResult) => {
    if (result.success) messageApi.success(result.message);
    else messageApi.error(result.message);
  };

  const togglePageSelection = (checked: boolean) => {
    setSelectedSchoolIds((current) =>
      checked
        ? pageSchoolIds
        : current.filter((id) => !pageSchoolIds.includes(id)),
    );
  };

  const unassignSelectedSchools = async () => {
    if (isBulkUnassigning || selectedSchoolIds.length === 0) return;
    setIsBulkUnassigning(true);
    const results: Array<{ schoolId: string; result: AssignmentResult }> = [];
    for (const schoolId of selectedSchoolIds) {
      try {
        results.push({
          schoolId,
          result: await assignSchoolHead({
            schoolId,
            headId: UNASSIGNED_SCHOOL_HEAD,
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
      messageApi.success(
        `School Head removed from ${succeeded} ${succeeded === 1 ? "school" : "schools"}.`,
      );
      setSelectedSchoolIds([]);
    }
    setIsBulkUnassigning(false);
  };

  const changePage = (nextPage: number) => {
    setPage(Math.max(1, Math.min(totalPages, nextPage)));
    setSelectedSchoolIds([]);
    setStaffSchoolId(null);
  };

  const staffSchool = schools.find(
    (school) => school.school_id === staffSchoolId,
  );
  const staffGroups = useMemo(() => {
    if (!staffSchool) return [];
    const groups = new Map<string, SchoolStaff[]>();
    for (const account of getSchoolStaff(
      staffSchool,
      staffBySchool.get(staffSchool.school_id) ?? [],
    )) {
      const position =
        account.staff_id === staffSchool.school_head_id
          ? "School Head"
          : account.current_position_title?.trim() || "Position not recorded";
      const members = groups.get(position) ?? [];
      members.push(account);
      groups.set(position, members);
    }
    return [...groups.entries()];
  }, [staffSchool, staffBySchool]);

  return (
    <>
      {contextHolder}
      <Modal
        centered
        destroyOnHidden
        open={Boolean(staffSchool)}
        onCancel={() => setStaffSchoolId(null)}
        title={staffSchool ? `Staff at ${staffSchool.name}` : "School staff"}
        width={800}
        footer={
          <Button onClick={() => setStaffSchoolId(null)} variant="bordered">
            Close
          </Button>
        }
      >
        <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
          {staffGroups.length === 0 ? (
            <EmptyState
              compact
              title="No staff listed"
              description="No registered DepEd employees are listed for this school."
            />
          ) : (
            staffGroups.map(([position, members]) => (
              <section
                key={position}
                className="overflow-hidden rounded-lg border border-line-subtle"
              >
                <h3 className="flex items-center justify-between gap-3 bg-panel-muted px-4 py-3 text-sm font-semibold text-ink">
                  {position}
                  <span className="rounded-full bg-panel px-2 py-0.5 text-xs text-muted">
                    {members.length}{" "}
                    {members.length === 1 ? "member" : "members"}
                  </span>
                </h3>
                <ul className="divide-y divide-line-subtle">
                  {members.map((account) => (
                    <li key={account.staff_id} className="space-y-1 px-4 py-3">
                      <p className="font-medium text-ink">
                        {account.staff_display_name || "Name not available"}
                      </p>
                      {account.staff_id === staffSchool?.school_head_id && (
                        <p className="text-xs text-muted">
                          {account.current_position_title ||
                            "Position not recorded"}
                        </p>
                      )}
                      <p className="break-all text-sm text-muted">
                        {account.email}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </Modal>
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
            label="School Head coverage"
            name="coverage"
            onValueChange={resetPagination}
            options={[
              { label: "All schools", value: "all" },
              { label: "Needs School Head", value: "unassigned" },
              { label: "School Head assigned", value: "assigned" },
            ]}
          />
          <FormInput
            control={control}
            label="Search schools or staff"
            name="search"
            onValueChange={resetPagination}
            placeholder="School, code, staff name or position"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-sm text-muted">
            Showing{" "}
            <span className="font-semibold text-ink">
              {filteredSchools.length}
            </span>{" "}
            of {schools.length} schools
          </p>
          <span className="rounded-full bg-status-warn-bg px-2.5 py-1 text-xs font-medium text-status-warn-fg">
            {unassignedCount} need a School Head
          </span>
        </div>

        {selectedSchoolIds.length > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-primary/20 bg-primary-light/40 p-4">
            <div className="mr-auto self-center">
              <p className="text-sm font-semibold text-ink">
                {selectedSchoolIds.length}{" "}
                {selectedSchoolIds.length === 1 ? "school" : "schools"} selected
                on this page
              </p>
              <p className="mt-1 text-xs text-muted">
                Assign a School Head from each school’s staff list. This bulk
                action removes assignments.
              </p>
            </div>
            <Button
              className="min-h-11"
              loading={isBulkUnassigning}
              onClick={() => void unassignSelectedSchools()}
              type="button"
            >
              Remove selected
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
            <table className="w-full min-w-[1200px] border-collapse text-left text-sm">
              <thead className="bg-panel-muted text-xs font-medium text-muted">
                <tr>
                  <th className="w-12 px-4 py-3" scope="col">
                    <Checkbox
                      aria-label="Select all schools on this page"
                      checked={allPageSchoolsSelected}
                      indeterminate={
                        selectedOnPage.length > 0 && !allPageSchoolsSelected
                      }
                      onChange={(event) =>
                        togglePageSelection(event.target.checked)
                      }
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    School
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    IAD / district
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    Level
                  </th>
                  <th className="px-4 py-3 font-semibold" scope="col">
                    School Head
                  </th>
                  <th
                    className="sticky right-0 z-10 w-40 border-l border-line-subtle bg-panel-muted px-4 py-3 text-right font-semibold"
                    scope="col"
                  >
                    School staff
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {pageSchools.map((school) => {
                  const selected = selectedSchoolIds.includes(school.school_id);
                  const schoolStaff = getSchoolStaff(
                    school,
                    staffBySchool.get(school.school_id) ?? [],
                  );
                  return (
                    <tr
                      key={school.school_id}
                      className={
                        selected
                          ? "bg-primary-light/50"
                          : "hover:bg-panel-muted/50"
                      }
                    >
                      <td className="px-4 py-3">
                        <Checkbox
                          aria-label={`Select ${school.name}`}
                          checked={selected}
                          onChange={(event) =>
                            setSelectedSchoolIds((current) =>
                              event.target.checked
                                ? [...current, school.school_id]
                                : current.filter(
                                    (id) => id !== school.school_id,
                                  ),
                            )
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ink">{school.name}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          ID {school.school_code ?? "Not recorded"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">
                          IAD {IAD_ROMAN[school.iad] ?? school.iad}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {school.district}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink">{school.level}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {school.sector}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <SchoolHeadAssignmentEditor
                          accounts={accounts}
                          onResult={showAssignmentResult}
                          school={school}
                        />
                      </td>
                      <td className="sticky right-0 z-10 border-l border-line-subtle bg-panel px-4 py-3 text-right">
                        <Button
                          aria-haspopup="dialog"
                          aria-label={`View staff at ${school.name}`}
                          className="whitespace-nowrap px-3 text-sm"
                          onClick={() => setStaffSchoolId(school.school_id)}
                          type="button"
                          variant="bordered"
                        >
                          View staff ({schoolStaff.length})
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td
                    className="border-t border-line-subtle px-4 py-3"
                    colSpan={6}
                  >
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
