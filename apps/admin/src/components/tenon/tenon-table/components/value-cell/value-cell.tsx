import type { CellContext, CellData } from "@tanstack/react-table";

import { useSearchHighlight } from "#/components/tenon/tenon-search-highlight/hooks/use-search-highlight.ts";
import { TenonValue } from "#/components/tenon/tenon-value/tenon-value.tsx";

import type { TENON_TABLE_FEATURES } from "../../constants/tenon-table.constants.ts";

// Native defaultColumn rendering leaves module cells in control and highlights only declared search fields.
export function ValueCell<Data extends { id: string }, Value extends CellData>({
  cell,
  column,
  row,
}: CellContext<typeof TENON_TABLE_FEATURES, Data, Value>) {
  const search = useSearchHighlight();
  const meta = column.columnDef.meta;
  const field = "accessorKey" in column.columnDef ? column.columnDef.accessorKey : column.id;
  const highlight =
    search?.searchKeys.some((key) => key === field || key.replaceAll(".", "_") === column.id) ??
    false;
  const header = column.columnDef.header;
  return (
    <TenonValue
      value={cell.getValue()}
      valueType={meta?.valueType}
      row={row.original}
      empty={meta?.empty}
      highlight={highlight}
      mono={meta?.mono}
      copyable={meta?.copyable}
      label={(typeof header === "string" ? header : meta?.label) ?? column.id}
    />
  );
}
