import type { FlatNamespace } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { VALUE_TYPES } from "@tenon/contracts";
import type { FilterFields } from "@tenon/contracts";

import { FILTER_OPERATOR_KEYS } from "../constants/tenon-table.constants.ts";
import type { FilterLabel, FilterValue } from "../types/tenon-table.types.ts";
import type { getColumnLabels } from "../utils/column-labels.util.ts";
import { createQueryBuilderFields } from "../utils/query-builder-fields.util.ts";
import type { useReferenceFields } from "./use-reference-fields.ts";

// Names every filter field and value for the quick filters and the advanced filter, and picks the
// fields the advanced filter offers. Rebuilt only when one of its sources changes.
export function useFilterFieldLabels(
  filters: FilterFields,
  columnLabels: ReturnType<typeof getColumnLabels>,
  filterLabels: Readonly<Record<string, FilterLabel<FilterValue> | undefined>> | undefined,
  referenceFields: ReturnType<typeof useReferenceFields>,
) {
  const { t } = useTranslation<FlatNamespace[]>(["common"]);
  return useMemo(() => {
    const labels = filterLabels ?? {};
    function valueGroups(name: string) {
      const label = labels[name];
      return typeof label === "object" ? label.groups : undefined;
    }
    // A reference field needs its page source to be offered; other fields always qualify.
    function isOffered(name: string) {
      const reference = referenceFields.get(name);
      return reference === undefined || reference.source !== undefined;
    }
    // Namespaced enum keys resolve against the route's already-loaded module namespace;
    // reference IDs use remembered, page-known or short-ID labels.
    function labelValue(name: string, value: FilterValue) {
      const reference = referenceFields.get(name);
      if (reference && typeof value === "string") {
        return reference.resolveOption(value).label;
      }
      const options = columnLabels.get(name)?.enumOptions;
      const metadata =
        options && Object.hasOwn(options, String(value)) ? options[String(value)] : undefined;
      if (metadata) {
        return t(metadata.label);
      }
      const descriptor = labels[name];
      const option =
        typeof descriptor === "object"
          ? descriptor.options?.find((option) => Object.is(option.value, value))
          : undefined;
      return (
        option?.label ??
        (typeof value === "boolean"
          ? t(value ? "common:lists.true" : "common:lists.false")
          : String(value))
      );
    }
    // Column headings remain the first label source even for grouped or hidden definitions.
    function labelField(name: string) {
      const descriptor = labels[name];
      return (
        columnLabels.get(name)?.label ??
        (typeof descriptor === "string" ? descriptor : descriptor?.label) ??
        name
      );
    }
    const fieldLabels = Object.fromEntries(
      Object.entries(filters).map(([name, field]) => {
        let values: readonly FilterValue[] = [];
        if (field.type === VALUE_TYPES.ENUM) {
          values = field.values;
        } else if (field.type === VALUE_TYPES.BOOLEAN) {
          values = [true, false];
        }
        return [
          name,
          {
            label: labelField(name),
            groups: valueGroups(name),
            values: Object.fromEntries(
              values.map((value) => [String(value), labelValue(name, value)]),
            ),
          },
        ];
      }),
    );
    const advancedDefinition: FilterFields = Object.fromEntries(
      Object.entries(filters).filter(([name]) => {
        const visibility = columnLabels.get(name)?.search;
        return isOffered(name) && visibility !== false && visibility?.advancedFilter !== false;
      }),
    );
    const fields = createQueryBuilderFields(filters, fieldLabels, (operator) =>
      t(FILTER_OPERATOR_KEYS[operator]),
    );
    return { labelField, labelValue, valueGroups, isOffered, advancedDefinition, fields };
  }, [filters, columnLabels, filterLabels, referenceFields, t]);
}
