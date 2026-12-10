import * as yup from "yup";

export const schoolHeadAssignmentSchema = yup.object({
  schoolId: yup.string().uuid("Choose a valid school.").required(),
  headId: yup.string().required("Choose a School Head.").test(
    "head-id",
    "Choose a DepEd employee from this school.",
    (value) => value === UNASSIGNED_SCHOOL_HEAD || /^[0-9a-f-]{36}$/i.test(value ?? ""),
  ),
});

export type SchoolHeadAssignmentValues = yup.InferType<typeof schoolHeadAssignmentSchema>;

export const schoolDirectoryFilterSchema = yup.object({
  iad: yup.string().required(),
  district: yup.string().required(),
  coverage: yup.string().required(),
  search: yup.string().max(100).defined(),
});

export type SchoolDirectoryFilterValues = yup.InferType<typeof schoolDirectoryFilterSchema>;

export const UNASSIGNED_SCHOOL_HEAD = "__unassigned__";
