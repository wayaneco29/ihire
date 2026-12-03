import * as yup from "yup";

export const schoolAssignmentSchema = yup.object({
  schoolId: yup.string().uuid("Choose a valid school.").required(),
  evaluatorId: yup.string().required("Choose a school evaluator."),
});

export type SchoolAssignmentValues = yup.InferType<typeof schoolAssignmentSchema>;

export const schoolDirectoryFilterSchema = yup.object({
  iad: yup.string().required(),
  district: yup.string().required(),
  coverage: yup.string().required(),
  search: yup.string().max(100).defined(),
});

export type SchoolDirectoryFilterValues = yup.InferType<typeof schoolDirectoryFilterSchema>;

export const UNASSIGNED_SCHOOL_EVALUATOR = "__unassigned__";
