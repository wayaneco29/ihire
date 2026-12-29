export function normalizePhilippinePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const national = digits.startsWith("63") ? digits.slice(2) : digits;
  if (!/^9\d{9}$/.test(national)) return null;
  return `+63${national}`;
}
