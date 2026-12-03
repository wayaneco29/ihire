import * as yup from "yup";
import { USER_ROLES } from "@/constants/roles";

export const roleGrantSchema = yup.object({
  profileId: yup.string().uuid("Choose a valid account.").required(),
  role: yup
    .mixed<(typeof USER_ROLES)[number]>()
    .oneOf(USER_ROLES, "Choose a valid role.")
    .required("Choose a role."),
});

export type RoleGrantValues = yup.InferType<typeof roleGrantSchema>;

export const roleSearchSchema = yup.object({
  search: yup.string().max(100).defined(),
});

export type RoleSearchValues = yup.InferType<typeof roleSearchSchema>;
