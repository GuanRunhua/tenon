import { differenceInCalendarDays } from "date-fns";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const RELATIVE_FORMATTERS = new Map<string, Intl.RelativeTimeFormat>();

// Intl is relatively expensive to construct; the language alone determines its reuse.
function getRelativeFormatter(language: string) {
  let formatter = RELATIVE_FORMATTERS.get(language);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
    RELATIVE_FORMATTERS.set(language, formatter);
  }
  return formatter;
}

// D-330: minutes and hours round down; beyond a day, calendar days in the browser zone decide the
// wording, and from the cutoff the caller shows the date. Intl says "now", so "just now" is the caller's text.
export function formatRelativeTime(
  value: Date,
  now: Date,
  options: { language: string; justNow: string; cutoffDays?: number },
): { text: string } | { date: true } {
  const difference = value.getTime() - now.getTime();
  const distance = Math.abs(difference);
  if (distance < MINUTE) {
    return { text: options.justNow };
  }
  const formatter = getRelativeFormatter(options.language);
  const sign = Math.sign(difference);
  if (distance < HOUR) {
    return { text: formatter.format(sign * Math.floor(distance / MINUTE), "minute") };
  }
  const days = differenceInCalendarDays(value, now);
  // A 25-hour daylight-saving day can hold instants a full day apart on one calendar date.
  if (distance < DAY || days === 0) {
    return { text: formatter.format(sign * Math.floor(distance / HOUR), "hour") };
  }
  if (Math.abs(days) >= (options.cutoffDays ?? 7)) {
    return { date: true };
  }
  return { text: formatter.format(days, "day") };
}
