import { validIsoDate } from "./philippine-time";

/** A date/time entered in the posting form always represents Philippine time. */
export function postingDeadlineToIso(value: string): string {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !validIsoDate(value.slice(0, 10))) {
    throw new Error("Choose a valid deadline in Philippine time.");
  }
  const hour = Number(value.slice(11, 13));
  const minute = Number(value.slice(14, 16));
  if (hour > 23 || minute > 59) throw new Error("Choose a valid closing time.");
  return new Date(`${value}:00+08:00`).toISOString();
}

export function postingDeadlineInput(value: string): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 16);
}
