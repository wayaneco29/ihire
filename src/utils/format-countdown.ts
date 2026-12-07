function unit(value: number, label: string): string {
  return `${value} ${label}${value === 1 ? "" : "s"}`;
}

export function formatTimeUntil(value: string, now: number): string {
  const difference = Date.parse(value) - now;
  if (!Number.isFinite(difference)) return "Schedule time unavailable";
  if (difference <= 0) return "Evaluation has started";

  const totalMinutes = Math.floor(difference / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `Starts in ${[unit(days, "day"), hours ? unit(hours, "hour") : ""]
      .filter(Boolean)
      .join(" and ")}`;
  }
  if (hours > 0) {
    return `Starts in ${[unit(hours, "hour"), minutes ? unit(minutes, "minute") : ""]
      .filter(Boolean)
      .join(" and ")}`;
  }
  if (minutes > 0) return `Starts in ${unit(minutes, "minute")}`;
  return "Starts in less than a minute";
}
