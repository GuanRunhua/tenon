import type { DeepValue } from "@tanstack/react-form";

import type { BooleanFieldName, TextFieldName } from "../types/tenon-form-fields.types.ts";

// A text name's leaf accepts every string, so this runtime check also proves the leaf type that
// TypeScript cannot resolve for a generic model.
export function isTextFieldValue<Model, Name extends TextFieldName<Model>>(
  value: unknown,
): value is DeepValue<Model, Name> {
  return typeof value === "string";
}

// A boolean name's leaf accepts both true and false, so a boolean is always a valid write.
export function isBooleanFieldValue<Model, Name extends BooleanFieldName<Model>>(
  value: unknown,
): value is DeepValue<Model, Name> {
  return typeof value === "boolean";
}
