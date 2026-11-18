import { RiArrowDownLine, RiArrowUpDownLine, RiArrowUpLine } from "@remixicon/react";
import type { Header, ReactTable } from "@tanstack/react-table";
import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { TableHead } from "#/components/ui/table.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import { TABLE_ICON_FEEDBACK_CLASSES } from "../../../../../../constants/tenon-table.constants.ts";
import type { TENON_TABLE_FEATURES } from "../../../../../../constants/tenon-table.constants.ts";
import { useKeyboardTooltip } from "../../../../../../hooks/use-keyboard-tooltip.ts";
import { getNextSort } from "../../../../../../utils/list-navigation.util.ts";
import type { TableSettingsDefaults } from "../../../../../../utils/table-settings.util.ts";
import {
  getColumnPresentation,
  getColumnStyle,
  getPinClass,
} from "../../../../utils/column-presentation.util.ts";
import { getResizableLeaves } from "../../../../utils/column-resize.util.ts";
import { HeaderFilterContext } from "../../hooks/use-header-filter.ts";
import { ResizeHandle } from "../resize-handle/resize-handle.tsx";

const SORT_ICONS = {
  ascending: RiArrowUpLine,
  descending: RiArrowDownLine,
  none: RiArrowUpDownLine,
};
// Idle header icons show while their header is hovered or holds focus, and always on touch.
const IDLE_ICON_CLASSES =
  "opacity-0 transition-[color,opacity] duration-(--tn-duration-hover) motion-reduce:transition-none group-focus-within/header:opacity-100 group-hover/header:opacity-100 pointer-coarse:opacity-100";
type HeaderCellProps<Data extends { id: string }> = {
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>;
  header: Header<typeof TENON_TABLE_FEATURES, Data>;
  defaults: TableSettingsDefaults;
  sortFields: readonly string[];
  sort: string | undefined;
  defaultSort: string;
  onSortChange: (sort: string | undefined) => void;
  quickFilter: ReactNode;
  // This header's one keyboard target, and its place in the header's single Tab stop.
  target: "sort" | "filter" | "cell" | undefined;
  targetTabIndex: 0 | -1;
  // Whether its quick filter is shown and enabled.
  canFilter: boolean;
  onFocus: () => void;
  fillsHeight: boolean;
  fillColumnId?: string;
  isLast: boolean;
  getStartSize: (id: string, size: number) => number;
};
// Only the effective sort's column has a direction, including the module default.
function getSortDirection(effectiveSort: string, field: string) {
  if (effectiveSort.replace(/^-/, "") !== field) {
    return "none";
  }
  return effectiveSort.startsWith("-") ? "descending" : "ascending";
}
// Name the order a click applies; the cycle's last step restores the implicit default.
function getSortLabelKey(next: string | undefined) {
  if (next === undefined) {
    return "lists.sortDefault";
  }
  return next.startsWith("-") ? "lists.sortDescending" : "lists.sortAscending";
}
// Keep sorting, quick filters and native resize controls together at each header edge.
export function HeaderCell<Data extends { id: string }>({
  table,
  header,
  defaults,
  sortFields,
  sort,
  defaultSort,
  onSortChange,
  quickFilter,
  target,
  targetTabIndex,
  canFilter,
  onFocus,
  fillsHeight,
  fillColumnId,
  isLast,
  getStartSize,
}: HeaderCellProps<Data>) {
  // TanStack's header and column instances read live sizes and pins, which DataTableHeader's
  // props only signal; React Compiler would keep the first cell.
  "use no memo";
  const { t } = useTranslation(["common"]);
  const effectiveSort = sort ?? defaultSort;
  const field = header.column.id;
  const canSort = sortFields.includes(field);
  const leaves = header.getLeafHeaders().filter((leaf) => !leaf.subHeaders.length);
  const firstColumn = leaves[0]?.column ?? header.column;
  const lastColumn = leaves.at(-1)?.column ?? header.column;
  // A width on a first-row header would fix the fill column, which takes the rest.
  const spansFill = leaves.some((leaf) => leaf.column.id === fillColumnId);
  const columnWidth = header.subHeaders.length
    ? `${header.getSize()}px`
    : getColumnStyle(header.column, defaults).width;
  const side = firstColumn.getIsPinned();
  const direction = getSortDirection(effectiveSort, field);
  const isSorted = canSort && direction !== "none";
  const next = getNextSort(sort, field, defaultSort);
  const columnLabel =
    typeof header.column.columnDef.header === "string"
      ? header.column.columnDef.header
      : (header.column.columnDef.meta?.label ?? field);
  const sortLabel = t(getSortLabelKey(next), { field: columnLabel });
  const Icon = SORT_ICONS[direction];
  const presentation = getColumnPresentation(header.column);
  const sortTooltip = useKeyboardTooltip();
  const [isCellTooltipOpen, setIsCellTooltipOpen] = useState(false);
  // Keyboard focus adds the keys that apply to the tooltip; Enter already opens a filter-only
  // column's filter. Apple writes modifier symbols without a plus, such as ⌥↓.
  const modifier = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? "⌥" : "Alt+";
  const keyHint = [
    target === "sort" && canFilter && t("table.keys.filter", { modifier }),
    getResizableLeaves(header).length > 0 && t("table.keys.width", { modifier }),
  ]
    .filter(Boolean)
    .join(" · ");
  const cell = (
    <TableHead
      colSpan={header.colSpan}
      className={cn(
        "group/header relative cursor-default bg-(--tn-table-header) focus-within:bg-muted hover:bg-muted",
        // A header whose only keyboard target is the cell itself.
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]",
        getPinClass(firstColumn),
        presentation.className,
        fillsHeight && side && "z-30",
      )}
      style={{
        ...getColumnStyle(firstColumn, defaults),
        insetInlineEnd:
          side === "end" ? getColumnStyle(lastColumn, defaults).insetInlineEnd : undefined,
        width: spansFill ? undefined : columnWidth,
      }}
      aria-sort={canSort ? direction : undefined}
      tabIndex={target === "cell" ? targetTabIndex : undefined}
      onFocus={onFocus}
    >
      <div
        className={cn(
          "flex min-w-0 items-center gap-0 overflow-hidden pointer-coarse:min-h-tn-touch",
          presentation.align === "end" && "justify-end",
        )}
      >
        {!header.isPlaceholder &&
          (canSort ? (
            <Tooltip onOpenChange={sortTooltip.onOpenChange}>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    className={cn(
                      "static h-10 min-w-0 shrink cursor-pointer gap-1 rounded-none border-0 px-0 hover:bg-transparent dark:hover:bg-transparent",
                      // Any active translation makes the stretched target shrink to the button itself.
                      "active:not-aria-[haspopup]:translate-none",
                      // Stretch the sort hit area across the cell; sibling filters and resize edges sit above it.
                      "before:absolute before:inset-0 focus-visible:ring-0 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-ring focus-visible:before:outline-solid forced-colors:focus-visible:before:outline-[Highlight]",
                    )}
                    aria-label={sortLabel}
                    tabIndex={targetTabIndex}
                    data-header-sort=""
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
                    isSorted ? "text-primary" : ["text-muted-foreground", IDLE_ICON_CLASSES],
                  )}
                  aria-hidden="true"
                />
              </TooltipTrigger>
              <TooltipContent>
                <span>
                  {sortLabel}
                  {sortTooltip.byKeyboard && keyHint && (
                    <span className="block opacity-80">{keyHint}</span>
                  )}
                </span>
              </TooltipContent>
            </Tooltip>
          ) : (
            <span className="truncate">
              <table.FlexRender header={header} />
            </span>
          ))}
        {!header.isPlaceholder && header.subHeaders.length === 0 && quickFilter !== undefined && (
          // The wrapper keeps disabled filter hit areas above the stretched sort button. An open
          // menu takes focus and the pointer out of the header, so its funnel stays shown.
          <div
            data-header-filter=""
            className={cn(
              "relative z-10 shrink-0",
              IDLE_ICON_CLASSES,
              "has-aria-expanded:opacity-100 has-data-active:opacity-100",
            )}
          >
            <HeaderFilterContext
              value={{ tabIndex: target === "filter" ? targetTabIndex : -1, keyHint }}
            >
              {quickFilter}
            </HeaderFilterContext>
          </div>
        )}
      </div>
      <ResizeHandle
        table={table}
        header={header}
        leaves={leaves}
        columnLabel={columnLabel}
        isLast={isLast}
        fillColumnId={fillColumnId}
        getStartSize={getStartSize}
      />
    </TableHead>
  );
  if (target !== "cell") {
    return cell;
  }
  // A cell target has no other tooltip: keyboard focus alone opens its key line.
  return (
    <Tooltip
      open={isCellTooltipOpen}
      onOpenChange={(open, { reason }) => setIsCellTooltipOpen(open && reason === "trigger-focus")}
    >
      <TooltipTrigger render={cell} />
      <TooltipContent>
        <span className="opacity-80">{keyHint}</span>
      </TooltipContent>
    </Tooltip>
  );
}
