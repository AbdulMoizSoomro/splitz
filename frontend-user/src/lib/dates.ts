const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Expense dates carry no time of day ("2026-12-21"); payments and log entries do. */
export function isDateOnly(value: string): boolean {
  return DATE_ONLY.test(value);
}

/**
 * Parses an API date. `new Date("2026-12-21")` means midnight UTC, which is still December 20 for
 * anyone west of London, so a date without a time is read as that day in the user's own time zone.
 */
export function parseDate(value: string): Date {
  const day = DATE_ONLY.exec(value);
  return day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    : new Date(value);
}

/** Today as "2026-12-21" in the user's own time zone, for date inputs. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "Dec 21", with the year added once it is not the current one. */
export function formatDay(value: string, now: Date = new Date()): string {
  const date = parseDate(value);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** "December 2026", for grouping lists. */
export function formatMonth(value: string): string {
  return parseDate(value).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

/** "10:43 PM" */
export function formatTime(value: string): string {
  return parseDate(value).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}
