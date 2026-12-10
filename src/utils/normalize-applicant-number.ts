export function normalizeApplicantNumber(value: string) {
  return value
    .trim()
    .toLocaleUpperCase()
    .replace(/^(?:APP|AP)-?/, "")
    .replace(/[^A-Z0-9]/g, "");
}
