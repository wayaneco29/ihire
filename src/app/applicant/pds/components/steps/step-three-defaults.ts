import type { Json } from "@/types/database";
import type { PdsStepThreeValues } from "../../schema";

function asRecord(value: Json | undefined): Record<string, Json | undefined> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function asString(value: Json | undefined) {
  return typeof value === "string" ? value : "";
}

function asYear(value: Json | undefined) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) {
    const year = Number(value);
    return Number.isInteger(year) ? year : null;
  }
  return null;
}

type EducationRow = PdsStepThreeValues["education"][number];

export function createEmptyEducationRow(
  level: EducationRow["level"],
): EducationRow {
  return {
    pds_education_id: null,
    level,
    college_degree_completed:
      level === "COLLEGE" ? false : null,
    graduate_degree_type: null,
    graduate_degree_completed:
      level === "GRADUATE_STUDIES" ? false : null,
    graduate_units_earned: null,
    school_name: "",
    degree_course: "",
    period_from: null,
    period_to: null,
    highest_level_units_earned: "",
    year_graduated: null,
    honors_received: "",
  };
}

export function createStepThreeDefaults(draftData: Json): PdsStepThreeValues {
  const steps = asRecord(draftData);
  const step = asRecord(steps["3"] ?? null);
  const rows = Array.isArray(step.education) ? step.education : [];

  const parsedRows: EducationRow[] = rows.map((value) => {
      const row = asRecord(value);
      const level = asString(
        row.level,
      ) as PdsStepThreeValues["education"][number]["level"];
      return {
        pds_education_id:
          typeof row.pds_education_id === "string"
            ? row.pds_education_id
            : null,
        level,
        college_degree_completed:
          level === "COLLEGE"
            ? typeof row.college_degree_completed === "boolean"
              ? row.college_degree_completed
              : asYear(row.year_graduated) !== null
            : null,
        graduate_degree_type:
          row.graduate_degree_type === "MASTERS" ||
          row.graduate_degree_type === "DOCTORATE"
            ? (row.graduate_degree_type as "MASTERS" | "DOCTORATE")
            : null,
        graduate_degree_completed:
          level === "GRADUATE_STUDIES"
            ? typeof row.graduate_degree_completed === "boolean"
              ? row.graduate_degree_completed
              : false
            : null,
        graduate_units_earned: asYear(row.graduate_units_earned),
        school_name: asString(row.school_name),
        degree_course: asString(row.degree_course),
        period_from: asYear(row.period_from),
        period_to: asYear(row.period_to),
        highest_level_units_earned: asString(row.highest_level_units_earned),
        year_graduated: asYear(row.year_graduated),
        honors_received: asString(row.honors_received),
      };
    });
  const fixedLevels: EducationRow["level"][] = [
    "ELEMENTARY",
    "SECONDARY",
    "VOCATIONAL_TRADE",
    "COLLEGE",
  ];
  const fixedRows = fixedLevels.map(
    (level) =>
      parsedRows.find((row) => row.level === level) ??
      createEmptyEducationRow(level),
  );
  const graduateRows = parsedRows.filter(
    (row) => row.level === "GRADUATE_STUDIES",
  );

  return {
    education: [...fixedRows, ...graduateRows],
  };
}
