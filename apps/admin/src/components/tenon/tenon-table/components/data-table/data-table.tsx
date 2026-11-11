import { FlexRender, functionalUpdate, useTable } from "@tanstack/react-table";
import type { Column, ColumnDef, Row } from "@tanstack/react-table";
import { memo, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Table, TableBody, TableRow, TableCell } from "#/components/ui/table.tsx";
import { tenonConfigSchema } from "#/lib/schemas/tenon-config.schema.ts";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TENON_TABLE_FEATURES,
  TABLE_COLUMN_WIDTHS,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
  TABLE_WIDTH_SETTLE_MS,
} from "../../constants/tenon-table.constants.ts";
import { useTableRowState } from "../../hooks/use-table-actions-context.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import type { TenonTableSettings } from "../../types/tenon-table.types.ts";
import type { TableSettingsDefaults } from "../../utils/table-settings.util.ts";
import { TableCellContent } from "../table-cell-content/table-cell-content.tsx";
import { ValueCell } from "../value-cell/value-cell.tsx";
import { DataTableHeader } from "./components/data-table-header/data-table-header.tsx";
import { useColumnSizing } from "./hooks/use-column-sizing.ts";
import { getBoundedColumnSizes } from "./utils/column-layout.util.ts";
import {
  getColumnPresentation,
  getColumnStyle,
  getPinClass,
} from "./utils/column-presentation.util.ts";

type DataTableProps<Data extends { id: string }> = {
  items: readonly Data[];
  columns: ColumnDef<typeof TENON_TABLE_FEATURES, Data>[];
  sortFields: readonly string[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  page: number | undefined;
  pageSize: number;
  total: number | undefined;
  isFetching: boolean;
  isPending: boolean;
  isPaused: boolean;
  loadingDelayMs?: number;
  empty: ReactNode;
  settings: ReturnType<typeof useTableSettings>;
  onPinCapChange?: (isCapped: boolean) => void;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  columnFilters?: ReadonlyMap<string, ReactNode>;
  bounded?: boolean;
  enableColumnResizing?: boolean;
  temporarilyVisibleColumnIds?: readonly string[];
  columnPreferenceChangesDisabled?: boolean;
};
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
  isPending,
  isPaused,
  loadingDelayMs,
  empty,
  settings,
  onPinCapChange,
  focusRef,
  label,
  columnFilters,
  bounded = false,
  enableColumnResizing = true,
  temporarilyVisibleColumnIds,
  columnPreferenceChangesDisabled = false,
}: DataTableProps<Data>) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig();
  // Use the global scalar contract for local overrides too; undefined inherits and zero survives.
  const effectiveLoadingDelayMs =
    tenonConfigSchema.shape.components.shape.table.shape.loadingDelayMs
      .optional()
      .parse(loadingDelayMs) ?? config.components.table.loadingDelayMs;
  const loadingStyle: CSSProperties & { "--loading-delay": string } = {
    "--loading-delay": `${effectiveLoadingDelayMs}ms`,
  };
  const effectiveSort = sort ?? defaultSort;
  const element = useRef<HTMLTableElement>(null);
  // The width the table last rendered with; the observed width can run ahead of it.
  const [width, setWidth] = useState(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // A row can reveal configured editor columns without ever changing saved preferences.
  const renderedHidden = useMemo(
    () => settings.value.hidden.filter((id) => !temporarilyVisibleColumnIds?.includes(id)),
    [settings.value.hidden, temporarilyVisibleColumnIds],
  );
  const { sizes, resizing, applied, changeSizes, changeResizing, getLayout } = useColumnSizing(
    settings,
    width,
    renderedHidden,
    columnPreferenceChangesDisabled,
  );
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
    enableColumnResizing: enableColumnResizing && !columnPreferenceChangesDisabled,
    state: {
      columnOrder: settings.value.order,
      columnVisibility: Object.fromEntries(
        settings.defaults.columns.map(({ id }) => [id, !renderedHidden.includes(id)]),
      ),
      columnPinning: applied.pinning,
      columnSizing: sizes,
      columnResizing: resizing,
      pagination: { pageIndex: page === undefined ? 0 : page - 1, pageSize },
      sorting: [{ id: effectiveSort.replace(/^-/, ""), desc: effectiveSort.startsWith("-") }],
    },
    onColumnSizingChange: changeSizes,
    onColumnResizingChange: changeResizing,
    onColumnOrderChange: (updater) => {
      if (!columnPreferenceChangesDisabled) {
        settings.update({
          ...settings.value,
          order: functionalUpdate(updater, settings.value.order),
        });
      }
    },
    onColumnVisibilityChange: (updater) => {
      if (columnPreferenceChangesDisabled) {
        return;
      }
      const next = functionalUpdate(updater, table.state.columnVisibility);
      settings.update({ ...settings.value, hidden: Object.keys(next).filter((id) => !next[id]) });
    },
    onColumnPinningChange: (updater) => {
      if (!columnPreferenceChangesDisabled) {
        settings.update({
          ...settings.value,
          pinning: functionalUpdate(updater, settings.value.pinning),
        });
      }
    },
  });
  // The column sizes at a width, keyed by what that width changes in the markup: the pins that fit
  // and whether a spacer fills the rest.
  function getWidthLayout(at: number) {
    const { applied: pinned, sizes: atSizes } = getLayout(at);
    const { bounded, total } = getBoundedColumnSizes(settings.defaults, renderedHidden, atSizes);
    const key = [
      pinned.pinning.start.join(),
      pinned.pinning.end.join(),
      pinned.isCapped,
      at > total + 0.5,
    ].join("|");
    return { key, bounded, total };
  }
  // A moving width only resizes columns: their CSS variables follow every observation and the
  // table re-renders once the width settles, so a sidebar move does not re-render it per frame.
  // A width that changes the pins or the spacer renders at once.
  const followWidth = useEffectEvent((next: number) => {
    clearTimeout(settleTimer.current);
    const node = element.current;
    const { key, bounded, total } = getWidthLayout(next);
    if (!node || key !== getWidthLayout(width).key) {
      setWidth(next);
      return;
    }
    node.style.setProperty("--table-size", `${total}px`);
    node.style.setProperty("--table-viewport-width", `${next}px`);
    for (const [index, column] of bounded.entries()) {
      node.style.setProperty(`--col-${index}-size`, `${column.size}px`);
    }
    settleTimer.current = setTimeout(() => setWidth(next), TABLE_WIDTH_SETTLE_MS);
  });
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
        followWidth(entry.contentRect.width);
      }
    });
    observer.observe(scroll);
    return () => {
      observer.disconnect();
      clearTimeout(settleTimer.current);
    };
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
    node.style.setProperty("--table-viewport-width", width > 0 ? `${width}px` : "100%");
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
    renderedHidden,
    settings.value.order,
    width,
  ]);
  // Fixed-layout tracks must follow the same start/center/end order as headers and cells.
  const visible = [
    ...table.getStartVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getEndVisibleLeafColumns(),
  ];
  const hasSpacer = width > table.getTotalSize() + 0.5;
  const firstEnd = visible.findIndex((column) => column.getIsPinned() === "end");
  const spacerIndex = firstEnd < 0 ? visible.length : firstEnd;
  // A fixed trailing display area spans residual space without changing its logical width.
  const lastColumn = visible.at(-1);
  const trailingDisplayColumnId =
    hasSpacer &&
    spacerIndex === visible.length &&
    lastColumn &&
    !lastColumn.accessorFn &&
    lastColumn.columnDef.enableResizing === false &&
    !lastColumn.getIsPinned()
      ? lastColumn.id
      : undefined;
  const layoutKey = JSON.stringify([
    settings.value.order,
    renderedHidden,
    applied.pinning,
    hasSpacer,
  ]);
  const rows = table.getRowModel().rows;
  const isBusy = !isPaused && (isPending || isFetching);
  const isLoading = isBusy && rows.length === 0;
  const body = useMemo(
    () => (
      <TableRows
        rows={rows}
        columns={columns}
        visibleColumnCount={visible.length}
        defaults={settings.defaults}
        layoutKey={layoutKey}
        empty={isPaused ? null : empty}
        density={settings.density}
        hasSpacer={hasSpacer}
        trailingDisplayColumnId={trailingDisplayColumnId}
      />
    ),
    [
      rows,
      columns,
      visible.length,
      settings.defaults,
      layoutKey,
      empty,
      isPaused,
      settings.density,
      hasSpacer,
      trailingDisplayColumnId,
    ],
  );
  return (
    <div
      ref={focusRef}
      role="group"
      tabIndex={-1}
      aria-label={label}
      aria-busy={isBusy}
      style={loadingStyle}
      className={cn(
        "relative outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
        // The generated wrapper owns both axes so sticky headers and column pins share one scrollport.
        bounded &&
          "flex min-h-0 flex-1 flex-col [&>[data-slot=table-container]]:min-h-0 [&>[data-slot=table-container]]:flex-1 [&>[data-slot=table-container]]:overflow-auto",
      )}
    >
      {!isPaused && isFetching && rows.length > 0 && (
        <div
          data-slot="table-progress"
          className="pointer-events-none absolute inset-x-0 top-0 z-40 h-0.5 overflow-hidden"
          aria-hidden="true"
        >
          <Loading
            delay={effectiveLoadingDelayMs}
            silent
            className="block h-full"
            indicator={
              <span className="block h-full w-1/3 animate-navigation-progress bg-primary motion-reduce:w-full motion-reduce:animate-none" />
            }
          />
        </div>
      )}
      <Table
        ref={element}
        data-density={settings.density}
        className="table-fixed border-collapse"
        style={{ width: "max(100%, var(--table-size))" }}
      >
        <colgroup>
          {visible.flatMap((column, index) => [
            hasSpacer && index === spacerIndex ? <col key="spacer" /> : null,
            <col
              key={column.id}
              style={{ width: getColumnStyle(column, settings.defaults).width }}
            />,
          ])}
          {hasSpacer && spacerIndex === visible.length && <col />}
        </colgroup>
        <DataTableHeader
          table={table}
          defaults={settings.defaults}
          sortFields={sortFields}
          sort={sort}
          effectiveSort={effectiveSort}
          onSortChange={onSortChange}
          columnFilters={columnFilters}
          bounded={bounded}
          hasSpacer={hasSpacer}
          trailingDisplayColumnId={trailingDisplayColumnId}
        />
        {isLoading ? (
          <SkeletonRows
            columns={visible}
            defaults={settings.defaults}
            density={settings.density}
            hasSpacer={hasSpacer}
            trailingDisplayColumnId={trailingDisplayColumnId}
          />
        ) : (
          body
        )}
      </Table>
      <output className="sr-only">{isBusy ? t("lists.loading") : null}</output>
    </div>
  );
}
const DENSITY_PADDING = { compact: "py-2", standard: "py-3", comfortable: "py-4" } as const;
type SkeletonRowsProps<Data extends { id: string }> = {
  columns: Column<typeof TENON_TABLE_FEATURES, Data>[];
  defaults: TableSettingsDefaults;
  density: NonNullable<TenonTableSettings["density"]>;
  hasSpacer: boolean;
  trailingDisplayColumnId?: string;
};
// Decorative pending cells follow native column layout without constructing response rows.
function SkeletonRows<Data extends { id: string }>({
  columns,
  defaults,
  density,
  hasSpacer,
  trailingDisplayColumnId,
}: SkeletonRowsProps<Data>) {
  return (
    <TableBody aria-hidden="true" className="animate-loading-reveal">
      {[0, 1, 2, 3, 4].map((row) => {
        const endIndex = columns.findIndex((column) => column.getIsPinned() === "end");
        const beforeEnd = endIndex < 0 ? columns.length : endIndex;
        return (
          <TableRow key={row}>
            {columns.flatMap((column, index) => [
              hasSpacer && index === beforeEnd ? (
                <TableCell key="spacer" data-spacer="" className="bg-card p-0" />
              ) : null,
              <TableCell
                key={column.id}
                colSpan={column.id === trailingDisplayColumnId ? 2 : undefined}
                className={cn(
                  "overflow-hidden bg-card px-4",
                  DENSITY_PADDING[density],
                  getPinClass(column),
                  getColumnPresentation(column).className,
                )}
                style={
                  column.id === trailingDisplayColumnId
                    ? undefined
                    : getColumnStyle(column, defaults)
                }
              >
                <Skeleton
                  className={cn(
                    "h-5 w-3/4 motion-reduce:animate-none",
                    getColumnPresentation(column).align === "end" && "ms-auto",
                  )}
                />
              </TableCell>,
            ])}
            {hasSpacer && !trailingDisplayColumnId && beforeEnd === columns.length && (
              <TableCell data-spacer="" className="bg-card p-0" />
            )}
          </TableRow>
        );
      })}
    </TableBody>
  );
}
type RowLayout = {
  defaults: TableSettingsDefaults;
  density: NonNullable<TenonTableSettings["density"]>;
  hasSpacer: boolean;
  trailingDisplayColumnId?: string;
};
// Sizing never re-renders body rows; widths/offsets flow through inherited CSS variables.
function TableRows<Data extends { id: string }>({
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
            layout.hasSpacer,
            layout.trailingDisplayColumnId,
          ]}
          renderCells={() => renderRowCells(row, layout)}
        />
      ))}
      {rows.length === 0 && empty !== null && empty !== undefined && (
        <TableRow>
          <TableCell colSpan={visibleColumnCount + (layout.hasSpacer ? 1 : 0)} className="p-0">
            {/* Empty recovery follows the scrollport, including horizontal scrolling. */}
            <div className="sticky left-0 w-(--table-viewport-width) whitespace-normal">
              {empty}
            </div>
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
// A row's cells in visible order, with the spacer before the end-pinned columns or after the last.
function renderRowCells<Data extends { id: string }>(
  row: Row<typeof TENON_TABLE_FEATURES, Data>,
  { defaults, density, hasSpacer, trailingDisplayColumnId }: RowLayout,
) {
  const cells = row.getVisibleCells();
  const endIndex = cells.findIndex((cell) => cell.column.getIsPinned() === "end");
  const beforeEnd = endIndex < 0 ? cells.length : endIndex;
  return [
    ...cells.flatMap((cell, index) => [
      hasSpacer && index === beforeEnd ? (
        <TableCell
          key="spacer"
          data-spacer=""
          aria-hidden="true"
          className="bg-card p-0 group-hover:bg-muted"
        />
      ) : null,
      <TableCell
        key={cell.id}
        colSpan={cell.column.id === trailingDisplayColumnId ? 2 : undefined}
        className={cn(
          "overflow-hidden bg-card px-4 group-hover:bg-muted",
          DENSITY_PADDING[density],
          getPinClass(cell.column),
          getColumnPresentation(cell.column).className,
        )}
        style={
          cell.column.id === trailingDisplayColumnId
            ? undefined
            : getColumnStyle(cell.column, defaults)
        }
      >
        <TableCellContent rowId={row.id} columnId={cell.column.id}>
          <FlexRender cell={cell} />
        </TableCellContent>
      </TableCell>,
    ]),
    hasSpacer && !trailingDisplayColumnId && beforeEnd === cells.length ? (
      <TableCell
        key="trailing-spacer"
        data-spacer=""
        aria-hidden="true"
        className="bg-card p-0 group-hover:bg-muted"
      />
    ) : null,
  ];
}
// Flash subscriptions remain at the row boundary, including every sticky and spacer cell.
function ActionRow({ rowId, children }: { rowId: string; children: ReactNode }) {
  const { isFlashing } = useTableRowState(rowId);
  return <TableRow className={cn("group", isFlashing && "table-row-flash")}>{children}</TableRow>;
}
