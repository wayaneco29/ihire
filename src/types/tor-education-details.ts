export type TorEducationLevel = "COLLEGE" | "GRADUATE_STUDIES";

export type GraduateDegreeType = "MASTERS" | "DOCTORATE";

export type TorEducationDetails = {
  level: TorEducationLevel;
  school_name: string | null;
  degree_course: string | null;
  period_from: number | null;
  period_to: number | null;
  highest_level_units_earned: string | null;
  college_degree_completed: boolean | null;
  honors_received: string | null;
  graduate_degree_type: GraduateDegreeType | null;
  graduate_degree_completed: boolean | null;
  graduate_units_earned: number | null;
};
