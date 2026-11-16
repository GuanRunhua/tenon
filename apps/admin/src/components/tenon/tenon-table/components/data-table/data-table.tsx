import { functionalUpdate, useTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "#/components/feedback/loading/loading.tsx";
import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { Table } from "#/components/ui/table.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TENON_TABLE_FEATURES,
  TABLE_COLUMN_WIDTHS,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "../../constants/tenon-table.constants.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import { ValueCell } from "../value-cell/value-cell.tsx";
import { DataTableHeader } from "./components/data-table-header/data-table-header.tsx";
import { SkeletonRows } from "./components/skeleton-rows/skeleton-rows.tsx";
import { TableRows } from "./components/table-rows/table-rows.tsx";
import { useColumnSizing } from "./hooks/use-column-sizing.ts";
import { getFillColumnId } from "./utils/column-layout.util.ts";
import { getColumnStyle } from "./utils/column-presentation.util.ts";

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
  // Already checked against the table configuration's contract; undefined inherits.
  loadingDelayMs?: number;
  empty: ReactNode;
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults" | "density" | "update">;
  onPinCapChange?: (isCapped: boolean) => void;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  quickFilters?: ReadonlyMap<string, ReactNode>;
  fillsHeight?: boolean;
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
  quickFilters,
  fillsHeight = false,
  enableColumnResizing = true,
  temporarilyVisibleColumnIds,
  columnPreferenceChangesDisabled = false,
}: DataTableProps<Data>) {
  const { t } = useTranslation(["common"]);
  const config = useTenonConfig();
  const effectiveLoadingDelayMs = loadingDelayMs ?? config.components.table.loadingDelayMs;
  const loadingStyle: CSSProperties & { "--loading-delay": string } = {
    "--loading-delay": `${effectiveLoadingDelayMs}ms`,
  };
  const effectiveSort = sort ?? defaultSort;
  const element = useRef<HTMLTableElement>(null);
  // A scrollport width with the same pins as the latest observed one, which can run ahead of it.
  const [width, setWidth] = useState(0);
  const observedWidth = useRef(0);
  // A row can reveal configured editor columns without ever changing saved preferences.
  const renderedHidden = useMemo(
    () => settings.value.hidden.filter((id) => !temporarilyVisibleColumnIds?.includes(id)),
    [settings.value.hidden, temporarilyVisibleColumnIds],
  );
  const { sizes, resizing, applied, changeSizes, changeResizing, getPinning, getStartSize } =
    useColumnSizing(settings, width, renderedHidden, columnPreferenceChangesDisabled, element);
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
  const appliedStart = applied.pinning.start.join();
  const appliedEnd = applied.pinning.end.join();
  // Fixed table layout gives the fill column the rest of any width without React. Only a width
  // that changes the pins that fit renders, so a sidebar move or window resize renders nothing.
  const syncWidth = useEffectEvent(() => {
    const next = getPinning(observedWidth.current);
    if (
      next.isCapped !== applied.isCapped ||
      next.pinning.start.join() !== appliedStart ||
      next.pinning.end.join() !== appliedEnd
    ) {
      setWidth(observedWidth.current);
    }
  });
  useLayoutEffect(() => {
    const scroll = element.current?.parentElement;
    if (!scroll) {
      return;
    }
    observedWidth.current = scroll.clientWidth;
    syncWidth();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        observedWidth.current = entry.contentRect.width;
        syncWidth();
      }
    });
    observer.observe(scroll);
    return () => observer.disconnect();
  }, []);
  // New sizes, pins or visibility can change what fits the latest width, which `width` may trail.
  useLayoutEffect(() => {
    syncWidth();
  }, [sizes, settings.value.pinning, renderedHidden]);
  useLayoutEffect(() => {
    onPinCapChange?.(applied.isCapped);
  }, [onPinCapChange, applied.isCapped]);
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
    renderedHidden,
    settings.value.order,
  ]);
  // Fixed-layout tracks must follow the same start/center/end order as headers and cells.
  const visible = [
    ...table.getStartVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getEndVisibleLeafColumns(),
  ];
  const fillColumnId = getFillColumnId(
    settings.defaults,
    visible.map((column) => column.id),
    applied.pinning,
  );
  const layoutKey = JSON.stringify([settings.value.order, renderedHidden, applied.pinning]);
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
        fillColumnId={fillColumnId}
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
      fillColumnId,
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
        // The scrollport is the query container that sizes empty feedback to its visible width.
        "*:data-[slot=table-container]:@container",
        // The generated wrapper owns both axes so sticky headers and column pins share one scrollport.
        fillsHeight &&
          "flex min-h-0 flex-1 flex-col *:data-[slot=table-container]:min-h-0 *:data-[slot=table-container]:flex-1 *:data-[slot=table-container]:overflow-auto",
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
              <span className="block h-full w-1/3 animate-tn-navigation-progress bg-primary motion-reduce:w-full motion-reduce:animate-none" />
            }
          />
        </div>
      )}
      <Table
        ref={element}
        data-density={settings.density}
        className="table-fixed border-collapse"
        // Without an unpinned column to take the rest, the table keeps its columns' total width.
        style={{
          width: fillColumnId ? undefined : "var(--table-size)",
          minWidth: "var(--table-size)",
        }}
      >
        <colgroup>
          {visible.map((column) => (
            <col
              key={column.id}
              data-fill={column.id === fillColumnId ? column.id : undefined}
              style={{
                width:
                  column.id === fillColumnId
                    ? undefined
                    : getColumnStyle(column, settings.defaults).width,
              }}
            />
          ))}
        </colgroup>
        <DataTableHeader
          table={table}
          defaults={settings.defaults}
          sortFields={sortFields}
          sort={sort}
          defaultSort={defaultSort}
          onSortChange={onSortChange}
          quickFilters={quickFilters}
          fillsHeight={fillsHeight}
          fillColumnId={fillColumnId}
          getStartSize={getStartSize}
        />
        {isLoading ? (
          <SkeletonRows
            columns={visible}
            defaults={settings.defaults}
            density={settings.density}
            fillColumnId={fillColumnId}
          />
        ) : (
          body
        )}
      </Table>
      <output className="sr-only">{isBusy ? t("lists.loading") : null}</output>
    </div>
  );
}
