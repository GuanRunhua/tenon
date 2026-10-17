import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";

// React keys keep 1, "1" and true apart, as the model does.
export function getSelectValueKey(value: unknown): string {
  return `${typeof value}:${String(value)}`;
}

// The short reference that tells selected values without a name apart, as the table reference
// picker and the operation log show unnamed IDs: a string's last eight characters, or the whole
// string when it is no longer; the empty string, a real value, as `""`; numbers and booleans as
// written.
export function getSelectValueReference(value: unknown): string {
  if (value === "") {
    return '""';
  }
  return typeof value === "string" ? getShortReferenceLabel(value) : String(value);
}
