// Calendar days as the API writes them (`yyyy-MM-dd`), without a time zone.

const two = (value: number): string => String(value).padStart(2, "0");

/** The day it is where the person is: what a screen sends as `asOf`, so that "overdue" and "due" mean their day and not the server's (PRD L3). */
export function localDay(now: Date = new Date()): string {
  return `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The same day of the month `months` later, or the last day of that month when it has no such day; an empty string for what is not a day. */
export function addMonths(day: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) {
    return "";
  }
  const month = Number(match[2]) - 1 + months;
  const year = Number(match[1]) + Math.floor(month / 12);
  const last = new Date(Date.UTC(year, (month % 12) + 1, 0)).getUTCDate();
  return `${String(year)}-${two((month % 12) + 1)}-${two(Math.min(Number(match[3]), last))}`;
}
