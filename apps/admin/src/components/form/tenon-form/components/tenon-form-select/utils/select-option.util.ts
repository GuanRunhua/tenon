import { getShortReferenceLabel } from "#/lib/utils/reference-label.util.ts";

import type {
  MultipleSelectFieldName,
  SelectFieldName,
  SelectOptionValue,
  TenonFormSelectOption,
} from "../../../types/tenon-form-fields.types.ts";
import { isSelectOptionValue } from "../../../utils/field-value.util.ts";
import { SELECT_RETRY_ROW } from "../constants/tenon-form-select.constants.ts";
import type { SelectRetryRowValue } from "../types/tenon-form-select.types.ts";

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

// The text an option is searched by and shown as in a single input: explicit text first, then a
// string label.
export function getOptionText<Value>(option: TenonFormSelectOption<Value>): string {
  return option.textValue ?? (typeof option.label === "string" ? option.label : "");
}

// Every option needs nonblank text to be searched and announced; blank explicit text does not
// fall back to the label.
function hasOptionText<Value>(option: TenonFormSelectOption<Value>) {
  return getOptionText(option).trim() !== "";
}

// Static options are configuration: each value appears once with nonblank text.
export function checkStaticOptions<Value>(options: readonly TenonFormSelectOption<Value>[]) {
  const values = new Set<Value>();
  for (const option of options) {
    if (!hasOptionText(option)) {
      throw new Error(
        `Select option ${getSelectValueKey(option.value)} needs a nonblank textValue or string label`,
      );
    }
    if (values.has(option.value)) {
      throw new Error(`Select options repeat the value ${getSelectValueKey(option.value)}`);
    }
    values.add(option.value);
  }
}

// Source rows are data: a row without text is left out, and a value repeated within or across
// pages keeps its first occurrence and position.
export function getUniqueOptions<Option extends TenonFormSelectOption<unknown>>(
  options: readonly Option[],
) {
  const unique = new Map<unknown, Option>();
  for (const option of options) {
    if (hasOptionText(option) && !unique.has(option.value)) {
      unique.set(option.value, option);
    }
  }
  return [...unique.values()];
}

// The menu's Retry row travels through the Combobox like an option value.
export function isRetryRow(value: unknown): value is SelectRetryRowValue {
  return value === SELECT_RETRY_ROW;
}

// Static search keeps the original order and matches the trimmed query anywhere in the option
// text, ignoring case; an empty query shows every option. Match highlighting marks the same trimmed
// query (`splitHighlight`), so what filters a row is what its highlight marks.
export function filterSelectOptions<Option extends TenonFormSelectOption<unknown>>(
  options: readonly Option[],
  search: string,
) {
  const query = search.trim().toLowerCase();
  return query === ""
    ? options
    : options.filter((option) => getOptionText(option).toLowerCase().includes(query));
}

// The model's selection as option values: the array of a multiple leaf or the value of a single
// leaf, where null, undefined and anything else count as no selection.
export function readSelectedValues<
  Model,
  Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
>(value: unknown, isMultiple: boolean): SelectOptionValue<Model, Name>[] {
  if (isMultiple) {
    return Array.isArray(value) ? value.filter(isSelectOptionValue<Model, Name>) : [];
  }
  return isSelectOptionValue<Model, Name>(value) ? [value] : [];
}
