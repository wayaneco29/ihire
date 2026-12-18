export const USER_ROLES = [
  "APPLICANT",
  "DEPED_EMPLOYEE",
  "EVALUATOR",
  "SCHOOL_HEAD",
  "DOCUMENT_REVIEWER",
  "DIVISION_ASSESSOR",
  "HR",
  "SDS",
  "ASDS",
  "SUPER_ADMIN",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  APPLICANT: "Applicant",
  DEPED_EMPLOYEE: "DepEd employee",
  EVALUATOR: "Retired evaluator",
  SCHOOL_HEAD: "School Head",
  DOCUMENT_REVIEWER: "Document reviewer",
  DIVISION_ASSESSOR: "Division Office Assessor",
  HR: "Human resources",
  SDS: "School Division Superintendent",
  ASDS: "Assistant School Division Superintendent",
  SUPER_ADMIN: "Super Administrator",
};
