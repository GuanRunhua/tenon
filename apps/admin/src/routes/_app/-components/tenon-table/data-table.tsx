import { RiArrowDownLine, RiArrowUpDownLine, RiArrowUpLine } from "@remixicon/react";
import { functionalUpdate, useTable } from "@tanstack/react-table";
import type {
  Column,
  CellData,
  ColumnDef,
  ReactTable,
  Row,
  Updater,
  ColumnSizingState,
  columnResizingState,
} from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Separator } from "#/components/ui/separator.tsx";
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

import {
  TENON_TABLE_FEATURES,
  TABLE_COLUMN_WIDTHS,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "./constants/tenon-table.constants.ts";
import type { useTableSettings } from "./hooks/use-table-settings.ts";
import type { TenonTableSettings } from "./types/tenon-table.types.ts";
import { getAppliedTablePinning, reconcileTableSettings } from "./utils/table-settings.util.ts";
import type { TableSettingsDefaults } from "./utils/table-settings.util.ts";
import { ValueCell } from "./value-cell.tsx";

const SORT_ICONS = {
  ascending: RiArrowUpLine,
  descending: RiArrowDownLine,
  none: RiArrowUpDownLine,
};
const DENSITY_PADDING = { compact: "py-2", standard: "py-3", comfortable: "py-4" } as const;
type TableEngine<Data extends { id: string }> = ReactTable<typeof TENON_TABLE_FEATURES, Data>;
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
  settings: ReturnType<typeof useTableSettings>;
  onPinCapChange?: (isCapped: boolean) => void;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  columnFilters?: ReadonlyMap<string, ReactNode>;
  bounded?: boolean;
};
// Presentation remains in force for a module's cell override as well as the native default cell.
function getColumnPresentation<Data extends { id: string }, Value extends CellData>(
  column: Column<typeof TENON_TABLE_FEATURES, Data, Value>,
) {
  const meta = column.columnDef.meta;
  const type =
    typeof meta?.valueType === "string" ? meta.valueType : (meta?.valueType?.type ?? "text");
  const numeric = type === "number" || type === "money";
  const align = meta?.align ?? (numeric ? "end" : "start");
  return {
    align,
    className: cn(
      align === "end" ? "text-end" : "text-start",
      type === "text" ? "whitespace-normal" : "whitespace-nowrap",
      numeric && "tabular-nums",
    ),
  };
}
// Only the effective sort's column has a direction, including the module default.
function getSortDirection(effectiveSort: string, field: string) {
  if (effectiveSort.replace(/^-/, "") !== field) {
    return "none";
  }
  return effectiveSort.startsWith("-") ? "descending" : "ascending";
}
// Name the order a click applies; the third click restores the implicit default.
function getSortLabelKey(next: string | undefined) {
  if (next === undefined) {
    return "lists.sortDefault";
  }
  return next.startsWith("-") ? "lists.sortDescending" : "lists.sortAscending";
}
// Stable numeric CSS names also support column ids containing punctuation or spaces.
function getColumnStyle<Data extends { id: string }>(
  column: Column<typeof TENON_TABLE_FEATURES, Data>,
  defaults: TableSettingsDefaults,
): CSSProperties {
  const index = defaults.columns.findIndex((entry) => entry.id === column.id);
  const side = column.getIsPinned();
  return {
    width: `var(--col-${index}-size)`,
    position: side ? "sticky" : undefined,
    insetInlineStart: side === "start" ? `var(--col-${index}-start)` : undefined,
    insetInlineEnd: side === "end" ? `var(--col-${index}-end)` : undefined,
  };
}
// Boundary shadows indicate the scrollable middle without altering declared column widths.
function getPinClass<Data extends { id: string }>(
  column: Column<typeof TENON_TABLE_FEATURES, Data>,
) {
  const side = column.getIsPinned();
  return cn(
    side && "z-10",
    side === "start" &&
      column.getIsLastColumn("start") &&
      "shadow-[inset_-8px_0_8px_-8px_rgb(0_0_0/0.18)]",
    side === "end" &&
      column.getIsFirstColumn("end") &&
      "shadow-[inset_8px_0_8px_-8px_rgb(0_0_0/0.18)]",
  );
}
// Server data/URL sorting stay authoritative; column settings only change presentation.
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
  settings,
  onPinCapChange,
  focusRef,
  label,
  columnFilters,
  bounded = false,
}: DataTableProps<Data>) {
  const { t } = useTranslation(["common"]);
  const effectiveSort = sort ?? defaultSort;
  const element = useRef<HTMLTableElement>(null);
  const [width, setWidth] = useState(0);
  const [liveSizes, setLiveSizes] = useState<ColumnSizingState | undefined>();
  const [resizing, setResizing] = useState(getDefaultColumnResizingState);
  const resizingRef = useRef(resizing);
  const sizesRef = useRef(settings.value.sizes);
  const sizes = liveSizes ?? settings.value.sizes;
  const applied = getAppliedTablePinning(
    settings.defaults,
    { ...settings.value, sizes },
    settings.desktop,
    width,
  );
  // Native sizing calls every move; browser persistence waits until its resizing state ends.
  function changeSizes(updater: Updater<ColumnSizingState>) {
    const next = reconcileTableSettings(settings.defaults, {
      ...settings.value,
      sizes: functionalUpdate(updater, sizesRef.current),
    }).sizes;
    sizesRef.current = next;
    if (resizingRef.current.isResizingColumn) {
      setLiveSizes(next);
    } else {
      settings.update({ ...settings.value, sizes: next });
    }
  }
  // TanStack owns mouse/touch listeners and release; commit their final clamped size once.
  function changeResizing(updater: Updater<columnResizingState>) {
    const next = functionalUpdate(updater, resizingRef.current);
    const ended = resizingRef.current.isResizingColumn && !next.isResizingColumn;
    resizingRef.current = next;
    setResizing(next);
    if (ended) {
      settings.update({ ...settings.value, sizes: sizesRef.current });
      setLiveSizes(undefined);
    }
  }
  const table = useTable({
    features: TENON_TABLE_FEATURES,
    columns,
    data: items,
    getRowId: (row) => row.id,
    defaultColumn: {
      cell: ValueCell,
      size: TABLE_COLUMN_WIDTHS.text,
      minSize: TABLE_COLUMN_MIN_SIZE,
      maxSize: TABLE_COLUMN_MAX_SIZE,
    },
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    columnResizeMode: "onChange",
    state: {
      columnOrder: settings.value.order,
      columnVisibility: Object.fromEntries(
        settings.defaults.columns.map(({ id }) => [id, !settings.value.hidden.includes(id)]),
      ),
      columnPinning: applied.pinning,
      columnSizing: sizes,
      columnResizing: resizing,
      pagination: { pageIndex: page - 1, pageSize },
      sorting: [{ id: effectiveSort.replace(/^-/, ""), desc: effectiveSort.startsWith("-") }],
    },
    onColumnSizingChange: changeSizes,
    onColumnResizingChange: changeResizing,
    onColumnOrderChange: (updater) =>
      settings.update({
        ...settings.value,
        order: functionalUpdate(updater, settings.value.order),
      }),
    onColumnVisibilityChange: (updater) => {
      const next = functionalUpdate(updater, table.state.columnVisibility);
      settings.update({ ...settings.value, hidden: Object.keys(next).filter((id) => !next[id]) });
    },
    onColumnPinningChange: (updater) =>
      settings.update({
        ...settings.value,
        pinning: functionalUpdate(updater, settings.value.pinning),
      }),
  });
  useLayoutEffect(() => {
    if (!resizingRef.current.isResizingColumn) {
      sizesRef.current = settings.value.sizes;
    }
  }, [settings.value.sizes]);
  useLayoutEffect(() => {
    const scroll = element.current?.parentElement;
    if (!scroll) {
      return;
    }
    setWidth(scroll.clientWidth);
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setWidth(entry.contentRect.width);
      }
    });
    observer.observe(scroll);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    onPinCapChange?.(applied.isCapped);
  }, [onPinCapChange, applied.isCapped]);
  const appliedStart = applied.pinning.start.join();
  const appliedEnd = applied.pinning.end.join();
  // Update widths and sticky offsets together; memoised body cells inherit live CSS variables.
  useLayoutEffect(() => {
    const node = element.current;
    if (!node) {
      return;
    }
    node.style.setProperty("--table-size", `${table.getTotalSize()}px`);
    for (const [index, entry] of settings.defaults.columns.entries()) {
      const column = table.getColumn(entry.id);
      if (!column) {
        continue;
      }
      node.style.setProperty(`--col-${index}-size`, `${column.getSize()}px`);
      node.style.setProperty(`--col-${index}-start`, `${column.getStart("start")}px`);
      node.style.setProperty(`--col-${index}-end`, `${column.getAfter("end")}px`);
    }
  }, [
    table,
    sizes,
    appliedStart,
    appliedEnd,
    settings.defaults,
    settings.value.hidden,
    settings.value.order,
  ]);
  const visible = table.getVisibleLeafColumns();
  const firstEnd = visible.findIndex((column) => column.getIsPinned() === "end");
  const spacerIndex = firstEnd < 0 ? visible.length : firstEnd;
  const layoutKey = JSON.stringify([settings.value.order, settings.value.hidden, applied.pinning]);
  const rows = table.getRowModel().rows;
  const body = useMemo(
    () => (
      <TableRows
        table={table}
        rows={rows}
        defaults={settings.defaults}
        layoutKey={layoutKey}
        empty={empty}
        density={settings.density}
      />
    ),
    [table, rows, settings.defaults, layoutKey, empty, settings.density],
  );
  return (
    <div
      ref={focusRef}
      tabIndex={-1}
      aria-label={label}
      aria-busy={isFetching}
      className={cn(
        "relative outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        // The generated wrapper owns both axes so sticky headers and column pins share one scrollport.
        bounded &&
          "flex min-h-0 flex-1 flex-col [&>[data-slot=table-container]]:min-h-0 [&>[data-slot=table-container]]:flex-1 [&>[data-slot=table-container]]:overflow-auto",
      )}
    >
      <div
        className={cn(
          "absolute inset-x-0 top-0 z-40 h-0.5 bg-brand transition-opacity",
          isFetching ? "opacity-100" : "opacity-0",
        )}
        aria-hidden="true"
      />
      <Table
        ref={element}
        data-density={settings.density}
        className="table-fixed border-collapse"
        style={{ width: "max(100%, var(--table-size))" }}
      >
        <colgroup>
          {visible.flatMap((column, index) => [
            index === spacerIndex ? <col key="spacer" /> : null,
            <col
              key={column.id}
              style={{ width: getColumnStyle(column, settings.defaults).width }}
            />,
          ])}
          {spacerIndex === visible.length && <col />}
        </colgroup>
        <TableHeader className={bounded ? "sticky top-0 z-20" : undefined}>
          {table.getHeaderGroups().map((group) => {
            const endIndex = group.headers.findIndex(
              (header) => header.column.getIsPinned() === "end",
            );
            const beforeEnd = endIndex < 0 ? group.headers.length : endIndex;
            return (
              <TableRow key={group.id}>
                {group.headers.flatMap((header, index) => {
                  const field = header.column.id;
                  const canSort = sortFields.includes(field);
                  const direction = getSortDirection(effectiveSort, field);
                  const next = getNextSort(sort, field);
                  const columnLabel =
                    typeof header.column.columnDef.header === "string"
                      ? header.column.columnDef.header
                      : (header.column.columnDef.meta?.label ?? field);
                  const Icon = SORT_ICONS[direction];
                  const presentation = getColumnPresentation(header.column);
                  return [
                    index === beforeEnd ? (
                      <TableHead
                        key="spacer"
                        data-spacer=""
                        aria-hidden="true"
                        className="bg-card p-0"
                      />
                    ) : null,
                    <TableHead
                      key={header.id}
                      colSpan={header.colSpan}
                      className={cn(
                        "relative bg-card px-4",
                        getPinClass(header.column),
                        presentation.className,
                        bounded && header.column.getIsPinned() && "z-30",
                      )}
                      style={{
                        ...getColumnStyle(header.column, settings.defaults),
                        width: header.subHeaders.length
                          ? `${header.getSize()}px`
                          : getColumnStyle(header.column, settings.defaults).width,
                      }}
                      aria-sort={canSort ? direction : undefined}
                    >
                      <div
                        className={cn(
                          "flex min-w-0 items-center gap-1 overflow-hidden",
                          presentation.align === "end" && "justify-end",
                        )}
                      >
                        {!header.isPlaceholder &&
                          (canSort ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className={cn(
                                "h-10 min-w-0 gap-2 px-2 pointer-coarse:h-11",
                                presentation.align === "end" ? "-mr-2" : "-ml-2",
                              )}
                              aria-label={t(getSortLabelKey(next), { field: columnLabel })}
                              onClick={() => onSortChange(next)}
                            >
                              <span className="truncate">
                                <table.FlexRender header={header} />
                              </span>
                              <Icon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            </Button>
                          ) : (
                            <span className="truncate">
                              <table.FlexRender header={header} />
                            </span>
                          ))}
                        {!header.isPlaceholder &&
                          header.subHeaders.length === 0 &&
                          columnFilters?.get(field)}
                      </div>
                      {header.column.getCanResize() && !header.isPlaceholder && (
                        <Separator
                          orientation="vertical"
                          tabIndex={0}
                          aria-label={t("table.columns.resize", { column: columnLabel })}
                          aria-valuenow={header.column.getSize()}
                          aria-valuemin={header.column.columnDef.minSize ?? TABLE_COLUMN_MIN_SIZE}
                          aria-valuemax={header.column.columnDef.maxSize ?? TABLE_COLUMN_MAX_SIZE}
                          className={cn(
                            // Header-edge target; coarse pointers get a 44px hit area.
                            "absolute inset-y-0 right-0 z-20 m-0 w-1 cursor-col-resize touch-none border-0 bg-transparent after:absolute after:-inset-x-2 after:inset-y-0 pointer-coarse:after:-inset-x-5 data-vertical:w-1",
                            // Opaque visible focus survives forced colours.
                            "hover:bg-ring focus-visible:bg-ring focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring forced-colors:hover:bg-[Highlight]",
                          )}
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onDoubleClick={(event) => {
                            event.stopPropagation();
                            header.column.resetSize();
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                              event.preventDefault();
                              event.stopPropagation();
                              table.setColumnSizing((previous) => ({
                                ...previous,
                                [field]:
                                  header.column.getSize() +
                                  (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 32 : 8),
                              }));
                            }
                          }}
                        />
                      )}
                    </TableHead>,
                  ];
                })}
                {beforeEnd === group.headers.length && (
                  <TableHead data-spacer="" aria-hidden="true" className="bg-card p-0" />
                )}
              </TableRow>
            );
          })}
        </TableHeader>
        {body}
      </Table>
      <output className="sr-only">{isFetching ? t("lists.loading") : null}</output>
    </div>
  );
}
// Sizing never re-renders body rows; widths/offsets flow through inherited CSS variables.
function TableRows<Data extends { id: string }>({
  table,
  rows,
  defaults,
  empty,
  density,
}: {
  table: TableEngine<Data>;
  rows: Row<typeof TENON_TABLE_FEATURES, Data>[];
  defaults: TableSettingsDefaults;
  layoutKey: string;
  empty: ReactNode;
  density: NonNullable<TenonTableSettings["density"]>;
}) {
  return (
    <TableBody>
      {rows.map((row) => {
        const cells = row.getVisibleCells();
        const endIndex = cells.findIndex((cell) => cell.column.getIsPinned() === "end");
        const beforeEnd = endIndex < 0 ? cells.length : endIndex;
        return (
          <ActionRow key={row.id} rowId={row.id}>
            {cells.flatMap((cell, index) => [
              index === beforeEnd ? (
                <TableCell
                  key="spacer"
                  data-spacer=""
                  aria-hidden="true"
                  className="bg-card p-0 group-hover:bg-muted"
                />
              ) : null,
              <TableCell
                key={cell.id}
                className={cn(
                  "overflow-hidden bg-card px-4 group-hover:bg-muted",
                  DENSITY_PADDING[density],
                  getPinClass(cell.column),
                  getColumnPresentation(cell.column).className,
                )}
                style={getColumnStyle(cell.column, defaults)}
              >
                <table.FlexRender cell={cell} />
              </TableCell>,
            ])}
            {beforeEnd === cells.length && (
              <TableCell
                data-spacer=""
                aria-hidden="true"
                className="bg-card p-0 group-hover:bg-muted"
              />
            )}
          </ActionRow>
        );
      })}
      {rows.length === 0 && empty !== null && empty !== undefined && (
        <TableRow>
          <TableCell colSpan={table.getVisibleLeafColumns().length + 1}>{empty}</TableCell>
        </TableRow>
      )}
    </TableBody>
  );
}
// Flash subscriptions remain at the row boundary, including every sticky and spacer cell.
function ActionRow({ rowId, children }: { rowId: string; children: ReactNode }) {
  const { isFlashing } = useTableRowState(rowId);
  return <TableRow className={cn("group", isFlashing && "table-row-flash")}>{children}</TableRow>;
}
