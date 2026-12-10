export const SCHOOL_ROLES = [
  "DOCUMENT_REVIEWER",
  "DEMO_TEACHING_SCORER",
  "NCOI_SCORER",
  "ASSESSMENT_SCORER",
] as const;

export type SchoolRole = (typeof SCHOOL_ROLES)[number];

export const SCHOOL_ROLE_LABELS: Record<SchoolRole, string> = {
  DOCUMENT_REVIEWER: "Physical Document Reviewer",
  DEMO_TEACHING_SCORER: "Demo Teaching Scorer",
  NCOI_SCORER: "NCOI Scorer",
  ASSESSMENT_SCORER: "Assessment Scorer",
};

export function isSchoolRole(value: string): value is SchoolRole {
  return SCHOOL_ROLES.includes(value as SchoolRole);
}
