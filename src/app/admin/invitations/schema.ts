import * as yup from "yup";

export const invitationSchema = yup.object({
  email: yup
    .string()
    .trim()
    .lowercase()
    .email("Enter a valid email address.")
    .required("Email is required."),
  role: yup
    .mixed<"HR" | "DOCUMENT_REVIEWER" | "DIVISION_ASSESSOR" | "SDS" | "ASDS" | "SUPER_ADMIN">()
    .oneOf(["HR", "DOCUMENT_REVIEWER", "DIVISION_ASSESSOR", "SDS", "ASDS", "SUPER_ADMIN"], "Choose an invitation role.")
    .required("Role is required."),
});

export type InvitationValues = yup.InferType<typeof invitationSchema>;
