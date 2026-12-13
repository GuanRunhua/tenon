import { TZDate, tzOffset } from "@date-fns/tz";
import { format } from "date-fns";

import type { TimePrecision } from "../types/tenon-form-time.types.ts";
import { parseCanonicalDate } from "./date-format.util.ts";
import { getDateKey, readDateRange } from "./date-value.util.ts";
import type { DateBounds, DateIssue } from "./date-value.util.ts";
import { parseTime } from "./time-value.util.ts";

export type DateTimeBounds = {
  minimum?: number | string;
  maximum?: number | string;
  issue?: DateIssue;
  days?: DateBounds;
};

// Local date-times are literal calendar/clock fields and never resolve a time zone.
export function parseLocalDateTime(value: unknown, precision: TimePrecision): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const [day, clock, extra] = value.split("T");
  return extra === undefined && parseCanonicalDate(day) && parseTime(clock, precision)
    ? value
    : undefined;
}

// Date display projects an existing instant without reconstructing it or trimming its precision.
export function getDateTimeKey(
  value: unknown,
  kind: "date" | "string",
  zone: string,
  precision: TimePrecision,
): string | undefined {
  if (kind === "string") {
    return parseLocalDateTime(value, precision);
  }
  const day = getDateKey(value, "date", zone);
  if (!day || !(value instanceof Date)) {
    return undefined;
  }
  return format(
    new TZDate(+value, zone),
    precision === "second" ? "yyyy-MM-dd'T'HH:mm:ss" : "yyyy-MM-dd'T'HH:mm",
  );
}

// Tries the zone's offsets a day either side of the fields, so the first fold wins whatever the
// viewer's own zone is; exact seconds roundtrip rejects gaps and unsafe offsets.
export function createDateTimeEdit(
  key: string,
  zone: string,
  precision: TimePrecision,
): Date | undefined {
  if (!parseLocalDateTime(key, precision)) {
    return undefined;
  }
  const expected = precision === "second" ? key : `${key}:00`;
  const fields = Date.parse(`${expected}Z`);
  const instants = [fields - 86_400_000, fields + 86_400_000]
    .map((probe) => fields - Math.round(tzOffset(zone, new Date(probe)) * 60) * 1000)
    .filter((instant) => getDateTimeKey(new Date(instant), "date", zone, "second") === expected);
  return instants.length > 0 ? new Date(Math.min(...instants)) : undefined;
}

// Bound values follow the active model; Dates compare exact instants and local strings compare fields.
export function resolveDateTimeBounds(
  minimum: Date | string | null | undefined,
  maximum: Date | string | null | undefined,
  kind: "date" | "string",
  zone: string,
  precision: TimePrecision,
): DateTimeBounds {
  const read = (value: Date | string | null | undefined) => {
    if (value === null || value === undefined) {
      return undefined;
    }
    if (kind === "string") {
      return parseLocalDateTime(value, precision);
    }
    const date = value instanceof Date ? value : createDateTimeEdit(value, zone, precision);
    return date && getDateTimeKey(date, "date", zone, precision) ? +date : undefined;
  };
  const min = read(minimum);
  const max = read(maximum);
  if (
    (minimum !== null && minimum !== undefined && min === undefined) ||
    (maximum !== null && maximum !== undefined && max === undefined)
  ) {
    return { issue: "configuration" };
  }
  const issue = min !== undefined && max !== undefined && min > max ? "interval" : undefined;
  const day = (value: number | string | undefined) =>
    typeof value === "number" ? getDateKey(new Date(value), "date", zone) : value?.slice(0, 10);
  return {
    minimum: min,
    maximum: max,
    issue,
    days: { minimum: day(min), maximum: day(max), issue },
  };
}

// Conversion validity and normal bound errors stay separate so representable edits can publish.
export function getDateTimeValueIssue(
  value: unknown,
  isRange: boolean,
  kind: "date" | "string",
  zone: string,
  precision: TimePrecision,
  bounds: DateTimeBounds,
): DateIssue | undefined {
  if (bounds.issue) {
    return bounds.issue;
  }
  if (value === null || value === undefined) {
    return undefined;
  }
  const scalarIssue = (entry: unknown): DateIssue | undefined => {
    if (!getDateTimeKey(entry, kind, zone, precision)) {
      return kind === "string" && precision === "minute" && parseLocalDateTime(entry, "second")
        ? "precision"
        : "invalid";
    }
    const current = entry instanceof Date ? +entry : entry;
    return (typeof current === "number" || typeof current === "string") &&
      ((bounds.minimum !== undefined && current < bounds.minimum) ||
        (bounds.maximum !== undefined && current > bounds.maximum))
      ? "bounds"
      : undefined;
  };
  if (!isRange) {
    return scalarIssue(value);
  }
  const range = readDateRange(value);
  if (!range) {
    return "invalid";
  }
  for (const entry of [range.from, range.to]) {
    if (entry !== null) {
      const issue = scalarIssue(entry);
      if (issue) {
        return issue;
      }
    }
  }
  if (range.from === null && range.to === null) {
    return undefined;
  }
  if (range.from === null || range.to === null) {
    return "incomplete";
  }
  const from = range.from instanceof Date ? +range.from : range.from;
  const to = range.to instanceof Date ? +range.to : range.to;
  return (typeof from === "number" && typeof to === "number" && from > to) ||
    (typeof from === "string" && typeof to === "string" && from > to)
    ? "order"
    : undefined;
}
