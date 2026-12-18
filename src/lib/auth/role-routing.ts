import { USER_ROLES, type UserRole } from "@/constants/roles";

export const ROLE_HOME: Record<UserRole, string> = {
  APPLICANT: "/applicant/dashboard",
  DEPED_EMPLOYEE: "/applicant",
  EVALUATOR: "/role-retired",
  SCHOOL_HEAD: "/school-work",
  DOCUMENT_REVIEWER: "/document-reviewer/documents",
  DIVISION_ASSESSOR: "/division-office",
  HR: "/hr/dashboard",
  SDS: "/sds/postings",
  ASDS: "/asds/postings",
  SUPER_ADMIN: "/admin/invitations",
};

const ROLE_PATH_PREFIX: Record<UserRole, string> = {
  APPLICANT: "/applicant",
  DEPED_EMPLOYEE: "/applicant",
  EVALUATOR: "/evaluator",
  SCHOOL_HEAD: "/school-work",
  DOCUMENT_REVIEWER: "/document-reviewer",
  DIVISION_ASSESSOR: "/division-office",
  HR: "/hr",
  SDS: "/sds",
  ASDS: "/asds",
  SUPER_ADMIN: "/admin",
};

export function roleForPathname(pathname: string): UserRole | null {
  return USER_ROLES.find((role) => {
    const prefix = ROLE_PATH_PREFIX[role];
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  }) ?? null;
}

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && USER_ROLES.includes(value as UserRole);
}
