import { RiArrowUpLine, RiArrowDownLine, RiArrowUpDownLine } from "@remixicon/react";
import { useTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "#/components/ui/table.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import { useTableRowState } from "#/routes/_app/-hooks/use-table-actions-context.ts";
import { getNextSort } from "#/routes/_app/-utils/list-navigation.util.ts";

import { TENON_TABLE_FEATURES } from "./constants/tenon-table.constants.ts";
const SORT_ICONS = {
  ascending: RiArrowUpLine,
  descending: RiArrowDownLine,
  none: RiArrowUpDownLine,
};
type DataTableProps<Data extends { id: string }> = {
  items: readonly Data[];
  columns: ColumnDef<typeof TENON_TABLE_FEATURES, Data>[];
  sortFields: readonly string[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  page: number;
  pageSize: number;
  total: number | undefined;
  isFetching: boolean;
  empty: ReactNode;
  pinnedEndColumn?: string;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  columnFilters?: ReadonlyMap<string, ReactNode>;
};
// Only the effective sort's column, the default included, has a direction; the others are unsorted.
function getSortDirection(effectiveSort: string, field: string) {
  if (effectiveSort.replace(/^-/, "") !== field) {
    return "none";
  }
  return effectiveSort.startsWith("-") ? "descending" : "ascending";
}
// The label names the order a click applies; clearing an override returns to the default sort.
function getSortLabelKey(next: string | undefined) {
  if (next === undefined) {
    return "lists.sortDefault";
  }
  return next.startsWith("-") ? "lists.sortDescending" : "lists.sortAscending";
}
// Server data and URL state drive the v9 table; no client filtering, sorting or slicing is applied.
export function DataTable<Data extends { id: string }>({
  items,
  columns,
  sortFields,
  sort,
  defaultSort,
  onSortChange,
  page,
  pageSize,
  total,
  isFetching,
  empty,
  pinnedEndColumn,
  focusRef,
  label,
  columnFilters,
}: DataTableProps<Data>) {
  const { t } = useTranslation(["common"]);
  const effectiveSort = sort ?? defaultSort;
  const table = useTable({
    features: TENON_TABLE_FEATURES,
    columns,
    data: items,
    getRowId: (row) => row.id,
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    state: {
      columnPinning: { start: [], end: pinnedEndColumn ? [pinnedEndColumn] : [] },
      pagination: { pageIndex: page - 1, pageSize },
      sorting: [{ id: effectiveSort.replace(/^-/, ""), desc: effectiveSort.startsWith("-") }],
    },
  });
  return (
    <div
      ref={focusRef}
      tabIndex={-1}
      aria-label={label}
      aria-busy={isFetching}
      className="relative outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <div
        className={`absolute top-0 right-0 left-0 z-10 h-0.5 bg-brand transition-opacity ${isFetching ? "opacity-100" : "opacity-0"}`}
        aria-hidden="true"
      />
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const field = header.column.id;
                const canSort = sortFields.includes(field);
                const direction = getSortDirection(effectiveSort, field);
                const next = getNextSort(sort, field);
                const label =
                  typeof header.column.columnDef.header === "string"
                    ? header.column.columnDef.header
                    : field;
                const Icon = SORT_ICONS[direction];
                return (
                  <TableHead
                    key={header.id}
                    className={cn(
                      "bg-card px-4",
                      header.column.getIsPinned() === "end" &&
                        "sticky right-0 z-10 w-16 text-right",
                    )}
                    aria-sort={canSort ? direction : undefined}
                  >
                    <div className="flex items-center gap-1">
                      {!header.isPlaceholder &&
                        (canSort ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="-ml-2 h-10 gap-2 px-2 pointer-coarse:h-11"
                            aria-label={t(getSortLabelKey(next), { field: label })}
                            onClick={() => onSortChange(next)}
                          >
                            <table.FlexRender header={header} />
                            <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                          </Button>
                        ) : (
                          <table.FlexRender header={header} />
                        ))}
                      {!header.isPlaceholder &&
                        header.subHeaders.length === 0 &&
                        columnFilters?.get(field)}
                    </div>
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <ActionRow key={row.id} rowId={row.id}>
              {row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={cn(
                    "bg-card px-4 py-3 group-hover:bg-muted",
                    cell.column.getIsPinned() === "end" &&
                      "sticky right-0 z-10 w-16 text-right shadow-[-8px_0_8px_-8px_rgb(0_0_0/0.18)]",
                  )}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </ActionRow>
          ))}
          {table.getRowModel().rows.length === 0 && empty !== null && empty !== undefined && (
            <TableRow>
              <TableCell colSpan={columns.length}>{empty}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <output className="sr-only">{isFetching ? t("lists.loading") : null}</output>
    </div>
  );
}

// Keep the subscription at the row boundary rather than rebuilding the table's columns.
function ActionRow({ rowId, children }: { rowId: string; children: ReactNode }) {
  const { isFlashing } = useTableRowState(rowId);
  return <TableRow className={cn("group", isFlashing && "table-row-flash")}>{children}</TableRow>;
}
