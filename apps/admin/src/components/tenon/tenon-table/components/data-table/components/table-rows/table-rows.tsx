import { FlexRender } from "@tanstack/react-table";
import type { ColumnDef, Row } from "@tanstack/react-table";
import { memo } from "react";
import type { ReactNode } from "react";

import { TableBody, TableCell, TableRow } from "#/components/ui/table.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import type { TENON_TABLE_FEATURES } from "../../../../constants/tenon-table.constants.ts";
import { useTableRowState } from "../../../../hooks/use-table-actions-context.ts";
import { TableCellContent } from "../../../table-cell-content/table-cell-content.tsx";
import { DENSITY_PADDING } from "../../constants/data-table.constants.ts";
import type { RowLayout } from "../../types/data-table.types.ts";
import {
  getColumnPresentation,
  getColumnStyle,
  getPinClass,
} from "../../utils/column-presentation.util.ts";

// Sizing never re-renders body rows; widths/offsets flow through inherited CSS variables.
export function TableRows<Data extends { id: string }>({
  rows,
  columns,
  visibleColumnCount,
  layoutKey,
  empty,
  ...layout
}: RowLayout & {
  rows: Row<typeof TENON_TABLE_FEATURES, Data>[];
  columns: readonly ColumnDef<typeof TENON_TABLE_FEATURES, Data>[];
  visibleColumnCount: number;
  layoutKey: string;
  empty: ReactNode;
}) {
  // TanStack Table's row and cell instances read the live column order and pinning, which
  // `layoutKey` only signals; React Compiler would keep the first cells.
  "use no memo";
  return (
    <TableBody>
      {rows.map((row) => (
        <DataTableRow
          key={row.id}
          rowId={row.id}
          dependencies={[
            row.original,
            row.index,
            columns,
            layoutKey,
            layout.defaults,
            layout.density,
            layout.fillColumnId,
          ]}
          renderCells={() => renderRowCells(row, layout)}
        />
      ))}
      {rows.length === 0 && empty !== null && empty !== undefined && (
        <TableRow>
          <TableCell colSpan={visibleColumnCount} className="p-0">
            {/* Empty recovery follows the scrollport, including horizontal scrolling. */}
            <div className="sticky left-0 w-[100cqi] whitespace-normal">{empty}</div>
          </TableCell>
        </TableRow>
      )}
    </TableBody>
  );
}
// One body row. It renders again only when a value in `dependencies` changes: its record, its
// position, the column definitions (every cell renderer and its closures) or the layout. A
// refetch keeps unchanged records through Query's structural sharing, and flash, busy and
// highlight state reach the row through its own subscriptions.
const DataTableRow = memo(
  function DataTableRow({
    rowId,
    renderCells,
  }: {
    rowId: string;
    dependencies: readonly unknown[];
    renderCells: () => ReactNode;
  }) {
    // `renderCells` reads TanStack's live row and cell instances, as `TableRows` does.
    "use no memo";
    return <ActionRow rowId={rowId}>{renderCells()}</ActionRow>;
  },
  (before, after) =>
    before.rowId === after.rowId &&
    before.dependencies.length === after.dependencies.length &&
    before.dependencies.every((value, index) => Object.is(value, after.dependencies[index])),
);
// A row's cells in visible order; the unpinned fill column has no width or position of its own.
function renderRowCells<Data extends { id: string }>(
  row: Row<typeof TENON_TABLE_FEATURES, Data>,
  { defaults, density, fillColumnId }: RowLayout,
) {
  return row.getVisibleCells().map((cell) => (
    <TableCell
      key={cell.id}
      className={cn(
        "overflow-hidden bg-(--tn-table-cell) px-4 group-hover:bg-muted",
        DENSITY_PADDING[density],
        getPinClass(cell.column),
        getColumnPresentation(cell.column).className,
      )}
      style={cell.column.id === fillColumnId ? undefined : getColumnStyle(cell.column, defaults)}
    >
      <TableCellContent rowId={row.id} columnId={cell.column.id}>
        <FlexRender cell={cell} />
      </TableCellContent>
    </TableCell>
  ));
}
// Flash subscriptions remain at the row boundary, including every sticky cell.
function ActionRow({ rowId, children }: { rowId: string; children: ReactNode }) {
  const { isFlashing } = useTableRowState(rowId);
  return <TableRow className={cn("group", isFlashing && "table-row-flash")}>{children}</TableRow>;
}
