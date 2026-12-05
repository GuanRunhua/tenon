import { differenceInCalendarDays } from "date-fns";

// Calendar days use the viewer's local zone, including DST; future skew stays in today's bucket.
export function getDaysSinceActive(lastActiveAt: Date) {
  return Math.max(0, differenceInCalendarDays(new Date(), lastActiveAt));
}
