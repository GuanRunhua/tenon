import type { DeepValue } from "@tanstack/react-form";

import type {
  BooleanFieldName,
  MultipleSelectFieldName,
  SelectFieldName,
  SelectOptionValue,
  TextFieldName,
} from "../types/tenon-form-fields.types.ts";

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

// A Select name's leaf holds primitives or an array of them, so a primitive read from it is one
// of the field's option values.
export function isSelectOptionValue<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
>(value: unknown): value is SelectOptionValue<Model, Name> {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

// A Select writes values its typed options offered or the model already held, or null when a
// clearable single leaf declares it, so the write fits the generic leaf type.
export function isSelectFieldValue<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
>(
  value: unknown,
  {
    isMultiple,
    isNullable,
    offeredValues,
  }: { isMultiple: boolean; isNullable: boolean; offeredValues: ReadonlySet<unknown> },
): value is DeepValue<Model, Name> {
  if (isMultiple) {
    return Array.isArray(value) && value.every((item) => offeredValues.has(item));
  }
  return value === null ? isNullable : offeredValues.has(value);
}
