import type { Field } from "react-querybuilder";

import { FILTER_FIELD_TYPES, FILTER_OPERATORS, NULL_OPERATORS } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";
export type FilterOperator =
  | (typeof FILTER_OPERATORS)[keyof typeof FILTER_OPERATORS][number]
  | (typeof NULL_OPERATORS)[number];
export type FilterLabels<Fields extends FilterFields> = Readonly<
  Record<keyof Fields, { label: string; values?: Readonly<Record<string, string>> }>
>;

// Derive choices and editor kinds from the shared declaration; labels are the Admin's typed overlay.
export function createQueryBuilderFields<Fields extends FilterFields>(
  fields: Fields,
  labels: FilterLabels<Fields>,
  labelOperator: (operator: FilterOperator) => string,
): Field[] {
  const entries = Object.entries(fields).filter(
    (entry): entry is [Extract<keyof Fields, string>, Fields[Extract<keyof Fields, string>]] =>
      Object.hasOwn(fields, entry[0]),
  );
  return entries.map(([name, field]) => {
    const operators: readonly FilterOperator[] = field.nullable
      ? [...FILTER_OPERATORS[field.type], ...NULL_OPERATORS]
      : FILTER_OPERATORS[field.type];
    return {
      name,
      label: labels[name].label,
      operators: operators.map((operator) => ({ name: operator, label: labelOperator(operator) })),
      inputType:
        field.type === FILTER_FIELD_TYPES.DATE
          ? "date"
          : field.type === FILTER_FIELD_TYPES.NUMBER
            ? "number"
            : "text",
      valueEditorType:
        field.type === FILTER_FIELD_TYPES.ENUM
          ? (operator: string) =>
              operator === "in" || operator === "notIn" ? "multiselect" : "select"
          : field.type === FILTER_FIELD_TYPES.BOOLEAN
            ? "select"
            : "text",
      values:
        field.type === FILTER_FIELD_TYPES.ENUM
          ? field.values.map((value) => ({
              name: value,
              label: labels[name].values?.[value] ?? value,
            }))
          : field.type === FILTER_FIELD_TYPES.BOOLEAN
            ? [
                { name: "true", label: labels[name].values?.true ?? "true" },
                { name: "false", label: labels[name].values?.false ?? "false" },
              ]
            : undefined,
      defaultValue: field.type === FILTER_FIELD_TYPES.BOOLEAN ? "true" : "",
    };
  });
}
