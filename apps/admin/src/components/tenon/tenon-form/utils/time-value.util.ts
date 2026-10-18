import type { DeepKeys, DeepValue } from "@tanstack/react-form";

import type { TimePrecision } from "../types/tenon-form-time.types.ts";

export type TimeIssue = "invalid" | "precision" | "bounds" | "configuration" | "interval";
export type TimeBounds = { minimum?: string; maximum?: string; issue?: TimeIssue };

// Clock strings have no date or zone; exact grammar keeps comparison and display lossless.
export function parseTime(value: unknown, precision: TimePrecision): string | undefined {
  const pattern =
    precision === "minute" ? /^([01]\d|2[0-3]):[0-5]\d$/ : /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

// Limits use the same static precision and a single ordered day, never an overnight interval.
export function resolveTimeBounds(
  min: unknown,
  max: unknown,
  precision: TimePrecision,
): TimeBounds {
  const minimum = min === null || min === undefined ? undefined : parseTime(min, precision);
  const maximum = max === null || max === undefined ? undefined : parseTime(max, precision);
  if (
    (min !== null && min !== undefined && !minimum) ||
    (max !== null && max !== undefined && !maximum)
  ) {
    return { issue: "configuration" };
  }
  return {
    minimum,
    maximum,
    issue: minimum && maximum && minimum > maximum ? "interval" : undefined,
  };
}

// External finer strings stay visible and invalid, while absence keeps the native model untouched.
export function getTimeValueIssue(
  value: unknown,
  precision: TimePrecision,
  bounds: TimeBounds,
): TimeIssue | undefined {
  if (bounds.issue) {
    return bounds.issue;
  }
  if (value === null || value === undefined) {
    return undefined;
  }
  const clock = parseTime(value, precision);
  if (!clock) {
    return precision === "minute" && parseTime(value, "second") ? "precision" : "invalid";
  }
  return (bounds.minimum && clock < bounds.minimum) || (bounds.maximum && clock > bounds.maximum)
    ? "bounds"
    : undefined;
}

// The bound member restricts writable names; this guard narrows the native generic payload.
export function isTimeFieldWrite<Model, Name extends DeepKeys<Model>>(
  value: unknown,
  allowClear: boolean,
): value is DeepValue<Model, Name> {
  return typeof value === "string" || (value === null && allowClear);
}
