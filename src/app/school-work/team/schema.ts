import * as yup from "yup";
import { SCHOOL_ROLES } from "@/constants/school-roles";

export const schoolRoleMemberSchema = yup.object({
  profileId: yup.string().uuid("Choose a staff account.").required(),
  schoolRole: yup.mixed<(typeof SCHOOL_ROLES)[number]>().oneOf(SCHOOL_ROLES).required(),
});

export type SchoolRoleMemberValues = yup.InferType<typeof schoolRoleMemberSchema>;
