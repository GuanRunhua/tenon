import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type { EnumOptions } from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";

// Include nested definitions so hidden or grouped columns still supply filter labels and enum metadata.
export function getColumnLabels<Row extends RowData, Value extends CellData>(
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[],
) {
  const labels = new Map<
    string,
    { label?: string; enumOptions?: EnumOptions<string>; isLeaf: boolean }
  >();
  for (const column of columns) {
    const name =
      column.id ??
      ("accessorKey" in column && typeof column.accessorKey === "string"
        ? column.accessorKey
        : undefined);
    if (name) {
      const valueType = column.meta?.valueType;
      labels.set(name, {
        isLeaf: !("columns" in column && column.columns?.length),
        label: typeof column.header === "string" ? column.header : undefined,
        enumOptions:
          valueType !== null && typeof valueType === "object" && valueType.type === "enum"
            ? valueType.options
            : undefined,
      });
    }
    if ("columns" in column && column.columns) {
      for (const [key, value] of getColumnLabels(column.columns)) {
        labels.set(key, value);
      }
    }
  }
  return labels;
}
