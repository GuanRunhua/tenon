import type { CellData, Column } from "@tanstack/react-table";
import type { CSSProperties } from "react";

import { cn } from "#/lib/utils/class-names.util.ts";

import type { TENON_TABLE_FEATURES } from "../../../constants/tenon-table.constants.ts";
import type { TableSettingsDefaults } from "../../../utils/table-settings.util.ts";

// Presentation remains in force for a module's cell override as well as the native default cell.
export function getColumnPresentation<Data extends { id: string }, Value extends CellData>(
  column: Column<typeof TENON_TABLE_FEATURES, Data, Value>,
) {
  const meta = column.columnDef.meta;
  const type =
    typeof meta?.valueType === "string" ? meta.valueType : (meta?.valueType?.type ?? "text");
  const numeric = type === "number" || type === "money";
  const align = meta?.align ?? (numeric ? "end" : "start");
  // Display leaves, such as row buttons, sit closer to their neighbours than data and groups.
  const isDisplay = !column.accessorFn && column.columns.length === 0;
  return {
    align,
    className: cn(
      isDisplay ? "ps-2 pe-3" : "px-4",
      align === "end" ? "text-end" : "text-start",
      type === "text" ? "whitespace-normal" : "whitespace-nowrap",
      numeric && "tabular-nums",
    ),
  };
}
// Each defaults object is built once per column definitions, so its index map is too.
const columnIndexes = new WeakMap<TableSettingsDefaults, ReadonlyMap<string, number>>();
function getColumnIndex(defaults: TableSettingsDefaults, id: string) {
  let indexes = columnIndexes.get(defaults);
  if (!indexes) {
    indexes = new Map(defaults.columns.map((column, index) => [column.id, index]));
    columnIndexes.set(defaults, indexes);
  }
  return indexes.get(id) ?? -1;
}
// Stable numeric CSS names also support column ids containing punctuation or spaces.
export function getColumnStyle<Data extends { id: string }>(
  column: Column<typeof TENON_TABLE_FEATURES, Data>,
  defaults: TableSettingsDefaults,
): CSSProperties {
  const index = getColumnIndex(defaults, column.id);
  const side = column.getIsPinned();
  // Only the kit's chevron column has no settings entry: fixed and always last, it needs no
  // variables.
  if (index === -1) {
    return {
      width: `${column.getSize()}px`,
      position: side ? "sticky" : undefined,
      insetInlineEnd: side ? 0 : undefined,
    };
  }
  return {
    width: `var(--col-${index}-size)`,
    position: side ? "sticky" : undefined,
    insetInlineStart: side === "start" ? `var(--col-${index}-start)` : undefined,
    insetInlineEnd: side === "end" ? `var(--col-${index}-end)` : undefined,
  };
}
// Pinned cells sit above the scrolling cells; the edge shadow is DataTable's overlay beside them.
export function getPinClass<Data extends { id: string }>(
  column: Column<typeof TENON_TABLE_FEATURES, Data>,
) {
  return column.getIsPinned() ? "z-10" : undefined;
}
