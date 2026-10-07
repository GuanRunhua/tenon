import type { Field } from "react-querybuilder";

import { FILTER_FIELD_TYPES, FILTER_OPERATORS, NULL_OPERATORS } from "@tenon/contracts";
import type { FilterField, FilterFields } from "@tenon/contracts";
export type FilterOperator =
  | (typeof FILTER_OPERATORS)[keyof typeof FILTER_OPERATORS][number]
  | (typeof NULL_OPERATORS)[number];
export type FilterLabels<Fields extends FilterFields> = Readonly<
  Record<keyof Fields, { label: string; values?: Readonly<Record<string, string>> }>
>;

// Each field type picks its value editor; enum and boolean choices carry their translated labels.
function getValueEditor(
  field: FilterField,
  labels: FilterLabels<FilterFields>[string],
): Pick<Field, "inputType" | "valueEditorType" | "values"> {
  switch (field.type) {
    case FILTER_FIELD_TYPES.TEXT: {
      return { inputType: "text", valueEditorType: "text", values: undefined };
    }
    case FILTER_FIELD_TYPES.NUMBER: {
      return { inputType: "number", valueEditorType: "text", values: undefined };
    }
    case FILTER_FIELD_TYPES.DATE: {
      return { inputType: "date", valueEditorType: "text", values: undefined };
    }
    case FILTER_FIELD_TYPES.ENUM: {
      return {
        inputType: "text",
        valueEditorType: (operator: string) =>
          operator === "in" || operator === "notIn" ? "multiselect" : "select",
        values: field.values.map((value) => ({
          name: value,
          label: labels.values?.[value] ?? value,
        })),
      };
    }
    case FILTER_FIELD_TYPES.BOOLEAN: {
      return {
        inputType: "text",
        valueEditorType: "select",
        values: [
          { name: "true", label: labels.values?.true ?? "true" },
          { name: "false", label: labels.values?.false ?? "false" },
        ],
      };
    }
  }
}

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
      ...getValueEditor(field, labels[name]),
      defaultValue: field.type === FILTER_FIELD_TYPES.BOOLEAN ? "true" : "",
    };
  });
}
