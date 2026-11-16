import { useMemo } from "react";
import type { ReactNode } from "react";

import type { ListPagination } from "@tenon/contracts";

import { QuickFilter } from "../components/quick-filter/quick-filter.tsx";
import type { TableConfig } from "../types/table-config.types.ts";
import type { FilterLabel, FilterValue, TenonTableDefinition } from "../types/tenon-table.types.ts";
import type { getColumnLabels } from "../utils/column-labels.util.ts";
import {
  changeNormalFilterValue,
  readNormalFilterValue,
  toNormalFilterTree,
} from "../utils/normal-filter.util.ts";
import { captureTableIntent } from "../utils/table-intent.util.ts";
import type { useFilterFieldLabels } from "./use-filter-field-labels.ts";
import type { TableSearchController } from "./use-table-search.ts";

type QuickFilterOptions = {
  isEnabled: boolean;
  columnLabels: ReturnType<typeof getColumnLabels>;
  filterLabels: Readonly<Record<string, FilterLabel<FilterValue> | undefined>> | undefined;
  fieldLabels: ReturnType<typeof useFilterFieldLabels>;
  disabled: boolean;
  onOpenAdvanced: () => void;
};

// One quick filter per applicable visible leaf column, keyed by column id. Each commits the flat
// filter values; the map is rebuilt only when what the filters show or commit changes.
export function useQuickFilters<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination,
>(
  table: TableSearchController<TableConfig<Definition, Pagination>>,
  {
    isEnabled,
    columnLabels,
    filterLabels,
    fieldLabels,
    disabled,
    onOpenAdvanced,
  }: QuickFilterOptions,
) {
  const { definition, search, filterValues, setSearch, setFilterValues } = table;
  const isBuilderApplied = search.filter !== undefined;
  return useMemo(() => {
    const quickFilters = new Map<string, ReactNode>();
    if (!isEnabled) {
      return quickFilters;
    }
    const { labelField, labelValue, valueGroups, isOffered } = fieldLabels;
    for (const [name, field] of Object.entries(definition.filters)) {
      const column = columnLabels.get(name);
      if (
        !column?.isLeaf ||
        column.search === false ||
        column.search?.quickFilter === false ||
        !isOffered(name)
      ) {
        continue;
      }
      const descriptor = filterLabels?.[name];
      quickFilters.set(
        column.id,
        <QuickFilter
          key={name}
          config={definition}
          name={name}
          field={field}
          label={labelField(name)}
          allLabel={typeof descriptor === "object" ? descriptor.allLabel : undefined}
          value={readNormalFilterValue(filterValues, name)}
          onChange={(value) => {
            const next = changeNormalFilterValue(filterValues, name, value, definition);
            if (!toNormalFilterTree(next, definition).success) {
              return false;
            }
            return captureTableIntent(setSearch, () => setFilterValues(next)).then((accepted) =>
              accepted ? true : "cancelled",
            );
          }}
          labelValue={(value) => labelValue(name, value)}
          groups={valueGroups(name)}
          appliedBuilder={isBuilderApplied}
          disabled={disabled}
          onOpenAdvanced={onOpenAdvanced}
        />,
      );
    }
    return quickFilters;
  }, [
    isEnabled,
    definition,
    columnLabels,
    filterLabels,
    fieldLabels,
    filterValues,
    setSearch,
    setFilterValues,
    isBuilderApplied,
    disabled,
    onOpenAdvanced,
  ]);
}
