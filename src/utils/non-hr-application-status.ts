import type { PublicEnums } from "@/types/database-enums";

type ApplicationStatus = PublicEnums["application_status"];

export function getNonHrApplicationStatusForDisplay(
  status: ApplicationStatus,
): ApplicationStatus {
  return status === "ASSESSMENT_SCORED" ? "UNDER_EVALUATION" : status;
}
