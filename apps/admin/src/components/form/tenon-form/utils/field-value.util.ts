import type { DeepValue } from "@tanstack/react-form";

import type {
  BooleanFieldName,
  MultipleSelectFieldName,
  ReadOnlyNumberFieldName,
  SelectFieldName,
  SelectOptionValue,
  TextFieldName,
} from "../types/tenon-form-fields.types.ts";
import type { TagFieldName } from "../types/tenon-form-tag.types.ts";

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

// The control writes a finite number or null. It renders only for a NumberFieldName, whose leaf
// accepts both; any other number leaf type-checks only with a literal readOnly, so it never writes.
export function isNumberFieldValue<Model, Name extends ReadOnlyNumberFieldName<Model>>(
  value: unknown,
): value is DeepValue<Model, Name> {
  return value === null || (typeof value === "number" && Number.isFinite(value));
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

// Name eligibility proves assignment compatibility; runtime narrowing proves the actual payload.
export function isTagFieldValue<Model, Name extends TagFieldName<Model>>(
  value: unknown,
): value is DeepValue<Model, Name> {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string");
}
