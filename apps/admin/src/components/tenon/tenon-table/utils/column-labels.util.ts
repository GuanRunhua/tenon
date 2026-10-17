import type { CellData, ColumnDef, RowData } from "@tanstack/react-table";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";

// Include nested definitions so hidden or grouped columns still supply filter labels and enum metadata.
export function getColumnLabels<Row extends RowData, Value extends CellData>(
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Row, Value>[],
) {
  const labels = new Map<
    string,
    {
      id: string;
      label?: string;
      enumOptions?: EnumOptions<string>;
      isLeaf: boolean;
      search?: false | { quickFilter?: boolean; advancedFilter?: boolean };
    }
  >();
  for (const column of columns) {
    const accessorKey =
      "accessorKey" in column && typeof column.accessorKey === "string"
        ? column.accessorKey
        : undefined;
    const name = column.id ?? accessorKey?.replaceAll(".", "_");
    if (name) {
      const valueType = column.meta?.valueType;
      labels.set(name, {
        id: name,
        isLeaf: !("columns" in column && column.columns?.length),
        ...(column.meta?.search === undefined ? {} : { search: column.meta.search }),
        label: typeof column.header === "string" ? column.header : column.meta?.label,
        // Boolean true/false options label filter values the same way enum options do.
        enumOptions:
          valueType !== null &&
          typeof valueType === "object" &&
          (valueType.type === "enum" || valueType.type === "boolean")
            ? valueType.options
            : undefined,
      });
      // Definition-owned query fields retain their raw path; the panel uses the native column id.
      if (accessorKey && accessorKey !== name && !labels.has(accessorKey)) {
        const descriptor = labels.get(name);
        if (descriptor) {
          labels.set(accessorKey, descriptor);
        }
      }
    }
    if ("columns" in column && column.columns) {
      for (const [key, value] of getColumnLabels(column.columns)) {
        labels.set(key, value);
      }
    }
  }
  return labels;
}
