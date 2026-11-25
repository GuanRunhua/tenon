import { functionalUpdate, useTable } from "@tanstack/react-table";
import type { ColumnDef } from "@tanstack/react-table";
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, Ref } from "react";

import { Table } from "#/components/ui/table.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  ROW_OPEN_COLUMN_ID,
  TENON_TABLE_FEATURES,
  TABLE_COLUMN_WIDTHS,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "../../constants/tenon-table.constants.ts";
import type { useTableSettings } from "../../hooks/use-table-settings.ts";
import { pinTableColumn } from "../../utils/table-settings.util.ts";
import { DataRegion } from "../data-region/data-region.tsx";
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
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults" | "update">;
  onPinCapChange?: (isCapped: boolean) => void;
  focusRef?: Ref<HTMLDivElement>;
  label?: string;
  quickFilters?: ReadonlyMap<string, ReactNode>;
  quickFiltersDisabled?: boolean;
  fillsHeight?: boolean;
  enableColumnResizing?: boolean;
  temporarilyVisibleColumnIds?: readonly string[];
  columnPreferenceChangesDisabled?: boolean;
  // Header menus offer pin items only where the Columns list shows pin toggles.
  canShowPinItems?: boolean;
  onRowOpen?: (record: Data) => void;
};
// A side's shadow follows the horizontal scroll timeline: it shows while columns lie under it.
const EDGE_CLASSES =
  "pointer-events-none absolute top-0 z-30 h-[min(100%,var(--table-height,100%))] w-3 from-(--tn-table-pin-shadow-color) opacity-0 supports-[animation-timeline:scroll()]:[animation-timeline:--tn-table-x]";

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
  quickFiltersDisabled,
  fillsHeight = false,
  enableColumnResizing = true,
  temporarilyVisibleColumnIds,
  columnPreferenceChangesDisabled = false,
  canShowPinItems = true,
  onRowOpen,
}: DataTableProps<Data>) {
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
      // The chevron column stays last, so it joins end pins whenever there are any; it never
      // counts toward the pin cap. TanStack skips the id when the table has no such column.
      columnPinning: applied.pinning.end.length
        ? { ...applied.pinning, end: [...applied.pinning.end, ROW_OPEN_COLUMN_ID] }
        : applied.pinning,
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
    const node = element.current;
    const scroll = node?.parentElement;
    const overlays = scroll?.parentElement;
    if (!node || !scroll || !overlays) {
      return;
    }
    // The edge shadows clear a classic vertical scrollbar and stop at the table's last row.
    const syncEdges = () => {
      overlays.style.setProperty(
        "--table-scrollbar",
        `${scroll.offsetWidth - scroll.clientWidth}px`,
      );
      overlays.style.setProperty("--table-height", `${node.offsetHeight}px`);
    };
    observedWidth.current = scroll.clientWidth;
    syncWidth();
    syncEdges();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === scroll) {
          observedWidth.current = entry.contentRect.width;
          syncWidth();
        }
      }
      syncEdges();
    });
    observer.observe(scroll);
    observer.observe(node);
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
    // Focus and scrolling into view stop clear of the pinned columns, which stick over the rest.
    node.parentElement?.style.setProperty(
      "scroll-padding-inline",
      `${table.getStartTotalSize()}px ${table.getEndTotalSize()}px`,
    );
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
        density={settings.value.density}
        fillColumnId={fillColumnId}
        onRowOpen={onRowOpen}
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
      settings.value.density,
      fillColumnId,
      onRowOpen,
    ],
  );
  return (
    <DataRegion
      isBusy={isBusy}
      hasProgress={!isPaused && isFetching && rows.length > 0}
      loadingDelayMs={loadingDelayMs}
      focusRef={focusRef}
      label={label}
      className={cn(
        // The scrollport is the query container that sizes empty feedback to its visible width.
        "*:data-[slot=table-container]:@container",
        // Its horizontal scroll drives the edge shadows beside it.
        "[timeline-scope:--tn-table-x] *:data-[slot=table-container]:[scroll-timeline:--tn-table-x_inline]",
        // The generated wrapper owns both axes so sticky headers and column pins share one scrollport.
        fillsHeight &&
          "flex min-h-0 flex-1 flex-col *:data-[slot=table-container]:min-h-0 *:data-[slot=table-container]:flex-1 *:data-[slot=table-container]:overflow-auto",
      )}
    >
      <Table
        ref={element}
        data-density={settings.value.density}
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
          quickFiltersDisabled={quickFiltersDisabled}
          fillsHeight={fillsHeight}
          fillColumnId={fillColumnId}
          getStartSize={getStartSize}
          savedPinning={settings.value.pinning}
          appliedPinning={applied.pinning}
          // The inner-edge rule of the Columns list, which TanStack's own pin does not follow.
          onPin={(id, side) => {
            if (!columnPreferenceChangesDisabled) {
              settings.update(pinTableColumn(settings.value, id, side));
            }
          }}
          canChangeColumns={!columnPreferenceChangesDisabled}
          canShowPinItems={canShowPinItems}
        />
        {isLoading ? (
          <SkeletonRows
            columns={visible}
            defaults={settings.defaults}
            density={settings.value.density}
            fillColumnId={fillColumnId}
          />
        ) : (
          body
        )}
      </Table>
      {/* Each side's shadow lies on the scrolling columns, at its pin boundary or the grid edge. */}
      {(rows.length > 0 || isLoading) && (
        <>
          <span
            data-slot="table-edge"
            data-side="start"
            aria-hidden="true"
            style={{ insetInlineStart: `${table.getStartTotalSize()}px` }}
            className={cn(
              EDGE_CLASSES,
              "bg-linear-to-r supports-[animation-timeline:scroll()]:animate-[tn-table-edge-in_1ms_linear_both] supports-[animation-timeline:scroll()]:[animation-range:0_16px] rtl:bg-linear-to-l",
              applied.pinning.start.length === 0
                ? "not-supports-[animation-timeline:scroll()]:hidden"
                : "not-supports-[animation-timeline:scroll()]:opacity-100",
            )}
          />
          <span
            data-slot="table-edge"
            data-side="end"
            aria-hidden="true"
            // shortcut: the scrollbar offset assumes LTR, where it sits at the inline end; move it for RTL.
            style={{
              insetInlineEnd: `calc(${table.getEndTotalSize()}px + var(--table-scrollbar, 0px))`,
            }}
            className={cn(
              EDGE_CLASSES,
              "bg-linear-to-l supports-[animation-timeline:scroll()]:animate-[tn-table-edge-out_1ms_linear_both] supports-[animation-timeline:scroll()]:[animation-range:calc(100%-16px)_100%] rtl:bg-linear-to-r",
              applied.pinning.end.length === 0
                ? "not-supports-[animation-timeline:scroll()]:hidden"
                : "not-supports-[animation-timeline:scroll()]:opacity-100",
            )}
          />
        </>
      )}
    </DataRegion>
  );
}
