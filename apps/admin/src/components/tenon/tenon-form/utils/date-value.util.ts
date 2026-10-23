import { TZDate, tz, tzOffset } from "@date-fns/tz";
import type { DeepKeys, DeepValue } from "@tanstack/react-form";
import { format, isValid, parse, startOfDay } from "date-fns";

import type { DateFieldName, TenonDateRange } from "../types/tenon-form-date.types.ts";
import { parseCanonicalDate } from "./date-format.util.ts";

export type DateIssue =
  | "invalid"
  | "precision"
  | "incomplete"
  | "order"
  | "bounds"
  | "interval"
  | "configuration"
  | "unsupported";
export type DateBounds = { minimum?: string; maximum?: string; issue?: DateIssue };

// Projection only reads the original instant; strings never enter an effective-zone conversion.
export function getDateKey(
  value: unknown,
  valueType: "date" | "string",
  timeZone: string,
): string | undefined {
  if (valueType === "string") {
    return parseCanonicalDate(value) ? String(value) : undefined;
  }
  if (!(value instanceof Date) || !isValid(value)) {
    return undefined;
  }
  const projected = new TZDate(+value, timeZone);
  return projected.getFullYear() >= 1 && projected.getFullYear() <= 9999
    ? format(projected, "yyyy-MM-dd")
    : undefined;
}

// Zone-free string fields read a Date limit as its browser-local calendar day.
export function getLocalDateLimit(limit: Date | string | null | undefined) {
  return limit instanceof Date && isValid(limit) ? format(limit, "yyyy-MM-dd") : limit;
}

// Malformed limits fail closed; null removes only that endpoint's restriction.
export function resolveDateBounds(
  minimum: Date | string | null | undefined,
  maximum: Date | string | null | undefined,
  timeZone: string,
): DateBounds {
  const min =
    minimum === null || minimum === undefined
      ? undefined
      : getDateKey(minimum, minimum instanceof Date ? "date" : "string", timeZone);
  const max =
    maximum === null || maximum === undefined
      ? undefined
      : getDateKey(maximum, maximum instanceof Date ? "date" : "string", timeZone);
  let issue: DateIssue | undefined;
  if (
    (minimum !== null && minimum !== undefined && !min) ||
    (maximum !== null && maximum !== undefined && !max)
  ) {
    issue = "configuration";
  } else if (min && max && min > max) {
    issue = "interval";
  }
  return { minimum: min, maximum: max, issue };
}

// A valid day is compared lexically only after canonical validation, making limits inclusive.
export function getDateBoundsIssue(key: string, bounds: DateBounds): DateIssue | undefined {
  return (
    bounds.issue ??
    ((bounds.minimum && key < bounds.minimum) || (bounds.maximum && key > bounds.maximum)
      ? "bounds"
      : undefined)
  );
}

// The installed zone setters cannot safely write second-precision historical offsets.
// shortcut: reject unsafe conversions; extend only when the upstream setters are proven safe.
export function createDateEdit(key: string, timeZone: string): Date | undefined {
  if (!parseCanonicalDate(key)) {
    return undefined;
  }
  const candidate = parse(key, "yyyy-MM-dd", new TZDate(0, "UTC"), { in: tz(timeZone) });
  if (
    !isValid(candidate) ||
    !Number.isInteger(tzOffset(timeZone, candidate)) ||
    getDateKey(candidate, "date", timeZone) !== key ||
    +startOfDay(candidate, { in: tz(timeZone) }) !== +candidate ||
    getDateKey(new Date(+candidate - 1), "date", timeZone) === key
  ) {
    return undefined;
  }
  return new Date(+candidate);
}

// Unknown external range data remains recoverable without assuming it has endpoint properties.
export function readDateRange(value: unknown): TenonDateRange<unknown> | undefined {
  return value !== null && typeof value === "object" && "from" in value && "to" in value
    ? { from: value.from, to: value.to }
    : undefined;
}

// Native validation checks the current model, independently of whether its control is visible.
export function getDateValueIssue(
  value: unknown,
  isRange: boolean,
  valueType: "date" | "string",
  timeZone: string,
  bounds: DateBounds,
  allowOpenRange = false,
): DateIssue | undefined {
  if (bounds.issue) {
    return bounds.issue;
  }
  if (value === null || value === undefined) {
    return undefined;
  }
  if (!isRange) {
    const key = getDateKey(value, valueType, timeZone);
    return key ? getDateBoundsIssue(key, bounds) : "invalid";
  }
  const range = readDateRange(value);
  if (!range) {
    return "invalid";
  }
  const from = range.from === null ? undefined : getDateKey(range.from, valueType, timeZone);
  const to = range.to === null ? undefined : getDateKey(range.to, valueType, timeZone);
  if ((range.from !== null && !from) || (range.to !== null && !to)) {
    return "invalid";
  }
  if (!from && !to) {
    return undefined;
  }
  if ((!from || !to) && !allowOpenRange) {
    return "incomplete";
  }
  return from && to && from > to
    ? "order"
    : ((from ? getDateBoundsIssue(from, bounds) : undefined) ??
        (to ? getDateBoundsIssue(to, bounds) : undefined));
}

// The public name/mode boundary proves arbitrary values of this kind are writable.
export function isDateFieldWrite<
  Model,
  Name extends DeepKeys<Model> &
    (DateFieldName<Model, boolean, "date"> | DateFieldName<Model, boolean, "string">),
>(
  value: unknown,
  isRange: boolean,
  valueType: "date" | "string",
  allowClear: boolean,
): value is DeepValue<Model, Name> {
  const isScalar = (entry: unknown) =>
    valueType === "date" ? entry instanceof Date : typeof entry === "string";
  if (!isRange) {
    return value === null ? allowClear : isScalar(value);
  }
  const range = readDateRange(value);
  return (
    range !== undefined &&
    (range.from === null || isScalar(range.from)) &&
    (range.to === null || isScalar(range.to))
  );
}
