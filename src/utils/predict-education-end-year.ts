export function predictEducationEndYear(level: string, from: number | null) {
  if (from === null || !Number.isInteger(from) || from < 1900 || from > 9999) {
    return null;
  }
  switch (level) {
    case "ELEMENTARY": return from + 6;
    case "SECONDARY": return from + (from < 2012 ? 4 : 6);
    case "COLLEGE":
    case "GRADUATE_STUDIES": return from + 4;
    case "VOCATIONAL_TRADE": return from + 2;
    default: return null;
  }
}
