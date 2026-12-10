import * as yup from "yup";
import { USER_ROLES } from "@/constants/roles";

const GRANTABLE_ROLES = USER_ROLES.filter(
  (role) => role !== "DEPED_EMPLOYEE" && role !== "EVALUATOR" && role !== "SCHOOL_HEAD",
);

export const roleGrantSchema = yup.object({
  profileId: yup.string().uuid("Choose a valid account.").required(),
  role: yup
    .mixed<(typeof USER_ROLES)[number]>()
    .oneOf(GRANTABLE_ROLES, "Choose a role that can be granted directly.")
    .required("Choose a role."),
});

export type RoleGrantValues = yup.InferType<typeof roleGrantSchema>;

export const roleSearchSchema = yup.object({
  search: yup.string().max(100).defined(),
});

export type RoleSearchValues = yup.InferType<typeof roleSearchSchema>;
