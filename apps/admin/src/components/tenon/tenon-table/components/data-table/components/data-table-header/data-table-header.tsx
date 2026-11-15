import { RiArrowDownLine, RiArrowUpDownLine, RiArrowUpLine } from "@remixicon/react";
import type { ReactTable } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { TableHead, TableHeader, TableRow } from "#/components/ui/table.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_ICON_FEEDBACK_CLASSES,
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "../../../../constants/tenon-table.constants.ts";
import type { TENON_TABLE_FEATURES } from "../../../../constants/tenon-table.constants.ts";
import { getNextSort } from "../../../../utils/list-navigation.util.ts";
import type { TableSettingsDefaults } from "../../../../utils/table-settings.util.ts";
import {
  getColumnPresentation,
  getColumnStyle,
  getPinClass,
} from "../../utils/column-presentation.util.ts";

const SORT_ICONS = {
  ascending: RiArrowUpLine,
  descending: RiArrowDownLine,
  none: RiArrowUpDownLine,
};
type DataTableHeaderProps<Data extends { id: string }> = {
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>;
  defaults: TableSettingsDefaults;
  sortFields: readonly string[];
  sort: string | undefined;
  effectiveSort: string;
  onSortChange: (sort: string | undefined) => void;
  columnFilters?: ReadonlyMap<string, ReactNode>;
  bounded: boolean;
  hasSpacer: boolean;
  trailingDisplayColumnId?: string;
};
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
// Keep sorting, quick filters and native resize controls together at each header edge.
export function DataTableHeader<Data extends { id: string }>({
  table,
  defaults,
  sortFields,
  sort,
  effectiveSort,
  onSortChange,
  columnFilters,
  bounded,
  hasSpacer,
  trailingDisplayColumnId,
}: DataTableHeaderProps<Data>) {
  const { t } = useTranslation(["common"]);
  return (
    <TableHeader className={bounded ? "sticky top-0 z-20" : undefined}>
      {table.getHeaderGroups().map((group) => {
        const endIndex = group.headers.findIndex(
          (header) =>
            header
              .getLeafHeaders()
              .find((leaf) => !leaf.subHeaders.length)
              ?.column.getIsPinned() === "end",
        );
        const beforeEnd = endIndex < 0 ? group.headers.length : endIndex;
        return (
          <TableRow key={group.id}>
            {group.headers.flatMap((header, index) => {
              const field = header.column.id;
              const canSort = sortFields.includes(field);
              const leaves = header.getLeafHeaders().filter((leaf) => !leaf.subHeaders.length);
              const firstColumn = leaves[0]?.column ?? header.column;
              const lastColumn = leaves.at(-1)?.column ?? header.column;
              const spansResidual = lastColumn.id === trailingDisplayColumnId;
              const columnWidth = header.subHeaders.length
                ? `${header.getSize()}px`
                : getColumnStyle(header.column, defaults).width;
              const side = firstColumn.getIsPinned();
              const resizableLeaves = leaves.filter((leaf) => leaf.column.getCanResize());
              const canResize = header.column.getCanResize() && resizableLeaves.length > 0;
              const direction = getSortDirection(effectiveSort, field);
              const isSorted = canSort && direction !== "none";
              const next = getNextSort(sort, field);
              const columnLabel =
                typeof header.column.columnDef.header === "string"
                  ? header.column.columnDef.header
                  : (header.column.columnDef.meta?.label ?? field);
              const sortLabel = t(getSortLabelKey(next), { field: columnLabel });
              const Icon = SORT_ICONS[direction];
              const presentation = getColumnPresentation(header.column);
              return [
                hasSpacer && index === beforeEnd ? (
                  <TableHead
                    key="spacer"
                    data-spacer=""
                    aria-hidden="true"
                    className="bg-card p-0"
                  />
                ) : null,
                <TableHead
                  key={header.id}
                  colSpan={header.colSpan + (spansResidual ? 1 : 0)}
                  className={cn(
                    "relative cursor-default bg-card px-4 focus-within:bg-muted hover:bg-muted",
                    getPinClass(side === "end" ? firstColumn : lastColumn),
                    presentation.className,
                    bounded && side && "z-30",
                  )}
                  style={{
                    ...getColumnStyle(firstColumn, defaults),
                    insetInlineEnd:
                      side === "end"
                        ? getColumnStyle(lastColumn, defaults).insetInlineEnd
                        : undefined,
                    width: spansResidual ? undefined : columnWidth,
                  }}
                  aria-sort={canSort ? direction : undefined}
                >
                  <div
                    className={cn(
                      "flex min-w-0 items-center gap-0 overflow-hidden",
                      presentation.align === "end" && "justify-end",
                    )}
                  >
                    {!header.isPlaceholder &&
                      (canSort ? (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                className={cn(
                                  "static h-10 min-w-0 shrink cursor-pointer gap-1 rounded-none border-0 px-0 hover:bg-transparent dark:hover:bg-transparent pointer-coarse:h-11",
                                  // Any active translation makes the stretched target shrink to the button itself.
                                  "active:not-aria-[haspopup]:translate-none",
                                  // Stretch the sort hit area across the cell; sibling filters and resize edges sit above it.
                                  "before:absolute before:inset-0 focus-visible:ring-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-ring focus-visible:before:outline-solid forced-colors:focus-visible:before:outline-[Highlight]",
                                )}
                                aria-label={sortLabel}
                                onClick={() => onSortChange(next)}
                              />
                            }
                          >
                            <span className="truncate">
                              <table.FlexRender header={header} />
                            </span>
                            <Icon
                              className={cn(
                                "size-4 shrink-0",
                                TABLE_ICON_FEEDBACK_CLASSES,
                                isSorted ? "text-primary" : "text-muted-foreground",
                              )}
                              aria-hidden="true"
                            />
                          </TooltipTrigger>
                          <TooltipContent>{sortLabel}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <span className="truncate">
                          <table.FlexRender header={header} />
                        </span>
                      ))}
                    {!header.isPlaceholder &&
                      header.subHeaders.length === 0 &&
                      columnFilters?.has(field) && (
                        // The wrapper keeps disabled filter hit areas above the stretched sort button.
                        <div data-header-filter="" className="relative z-10 shrink-0">
                          {columnFilters.get(field)}
                        </div>
                      )}
                  </div>
                  {canResize && !header.isPlaceholder ? (
                    <Separator
                      orientation="vertical"
                      tabIndex={0}
                      aria-label={t("table.columns.resize", { column: columnLabel })}
                      data-column-divider="resize"
                      aria-valuenow={header.getSize()}
                      aria-valuemin={leaves.reduce(
                        (sum, leaf) =>
                          sum +
                          (leaf.column.getCanResize()
                            ? (leaf.column.columnDef.minSize ?? TABLE_COLUMN_MIN_SIZE)
                            : leaf.column.getSize()),
                        0,
                      )}
                      aria-valuemax={leaves.reduce(
                        (sum, leaf) =>
                          sum +
                          (leaf.column.getCanResize()
                            ? (leaf.column.columnDef.maxSize ?? TABLE_COLUMN_MAX_SIZE)
                            : leaf.column.getSize()),
                        0,
                      )}
                      className={cn(
                        "absolute inset-y-0 right-0 z-20 m-0 w-1 cursor-col-resize touch-none border-0 bg-border forced-color-adjust-none after:absolute after:inset-y-0 forced-colors:bg-[ButtonText] data-vertical:w-1",
                        // Header-edge target; coarse pointers get a hit area of at least 44px at any
                        // root size. The row's last handle keeps its target inside the table, or it
                        // would add scroll width.
                        index === group.headers.length - 1
                          ? "after:right-0 after:-left-2 pointer-coarse:after:left-auto pointer-coarse:after:w-tn-touch-fluid"
                          : "after:-inset-x-2 pointer-coarse:after:inset-x-[calc((100%-var(--spacing-tn-touch-fluid))/2)]",
                        // Opaque visible focus survives forced colours.
                        "hover:bg-ring focus-visible:bg-ring focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring forced-colors:hover:bg-[Highlight]",
                      )}
                      onMouseDown={(event) => {
                        event.stopPropagation();
                        header.getResizeHandler()(event);
                      }}
                      onTouchStart={(event) => {
                        event.stopPropagation();
                        header.getResizeHandler()(event);
                      }}
                      onClick={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => {
                        event.stopPropagation();
                        table.setColumnSizing((previous) =>
                          Object.fromEntries(
                            Object.entries(previous).filter(
                              ([id]) => !resizableLeaves.some((leaf) => leaf.column.id === id),
                            ),
                          ),
                        );
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                          event.preventDefault();
                          event.stopPropagation();
                          table.setColumnSizing((previous) => ({
                            ...previous,
                            ...Object.fromEntries(
                              resizableLeaves.map((leaf) => [
                                leaf.column.id,
                                leaf.column.getSize() +
                                  ((event.key === "ArrowLeft" ? -1 : 1) *
                                    (event.shiftKey ? 32 : 8)) /
                                    resizableLeaves.length,
                              ]),
                            ),
                          }));
                        }
                      }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      data-column-divider="fixed"
                      className="pointer-events-none absolute inset-y-0 right-0 w-px bg-border forced-color-adjust-none forced-colors:bg-[ButtonText]"
                    />
                  )}
                </TableHead>,
              ];
            })}
            {hasSpacer && !trailingDisplayColumnId && beforeEnd === group.headers.length && (
              <TableHead data-spacer="" aria-hidden="true" className="bg-card p-0" />
            )}
          </TableRow>
        );
      })}
    </TableHeader>
  );
}
