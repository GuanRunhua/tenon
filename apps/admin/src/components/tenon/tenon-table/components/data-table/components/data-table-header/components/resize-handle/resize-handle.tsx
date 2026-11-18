import type { Header, ReactTable } from "@tanstack/react-table";
import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { Separator } from "#/components/ui/separator.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";

import {
  TABLE_COLUMN_MIN_SIZE,
  TABLE_COLUMN_MAX_SIZE,
} from "../../../../../../constants/tenon-table.constants.ts";
import type { TENON_TABLE_FEATURES } from "../../../../../../constants/tenon-table.constants.ts";

type ResizeHandleProps<Data extends { id: string }> = {
  table: ReactTable<typeof TENON_TABLE_FEATURES, Data>;
  header: Header<typeof TENON_TABLE_FEATURES, Data>;
  // The header's leaf columns; a group header resizes the resizable ones together.
  leaves: Header<typeof TENON_TABLE_FEATURES, Data>[];
  columnLabel: string;
  // The row's last handle keeps its hit area inside the table.
  isLast: boolean;
  fillColumnId?: string;
  getStartSize: (id: string, size: number) => number;
};
// A header's right edge: a focusable resize separator, or nothing when the edge is fixed.
export function ResizeHandle<Data extends { id: string }>({
  table,
  header,
  leaves,
  columnLabel,
  isLast,
  fillColumnId,
  getStartSize,
}: ResizeHandleProps<Data>) {
  // TanStack's header and column instances read live sizes, which the props only signal; React
  // Compiler would keep the first values.
  "use no memo";
  const { t } = useTranslation(["common"]);
  const [separator, setSeparator] = useState<HTMLDivElement | null>(null);
  const resizableLeaves = leaves.filter((leaf) => leaf.column.getCanResize());
  const canResize = header.column.getCanResize() && resizableLeaves.length > 0;
  const showsFill = leaves.some((leaf) => leaf.column.id === fillColumnId);
  // A separator over the fill column announces the width it shows, as keyboard resizing starts
  // from it.
  const announce = useEffectEvent(() => {
    const shown = leaves.reduce(
      (sum, leaf) => sum + getStartSize(leaf.column.id, leaf.column.getSize()),
      0,
    );
    separator?.setAttribute("aria-valuenow", String(shown));
  });
  // One observer per mounted fill separator: its cell resizes with the fill column, including on
  // a viewport change that renders nothing.
  useLayoutEffect(() => {
    const cell = separator?.parentElement;
    if (!showsFill || !cell) {
      return;
    }
    const observer = new ResizeObserver(() => announce());
    observer.observe(cell);
    return () => observer.disconnect();
  }, [separator, showsFill]);
  // Every render, such as a drag frame, updates the value without touching the observer. A passive
  // effect measures after DataTable's layout effect has applied the new column sizes.
  useEffect(() => {
    if (showsFill) {
      announce();
    }
  });
  if (!canResize || header.isPlaceholder) {
    return null;
  }
  return (
    <Separator
      ref={setSeparator}
      orientation="vertical"
      tabIndex={0}
      aria-label={t("table.columns.resize", { column: columnLabel })}
      data-column-divider="resize"
      data-resizing={header.column.getIsResizing() || undefined}
      aria-valuenow={showsFill ? undefined : header.getSize()}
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
        "absolute inset-y-0 right-0 z-20 m-0 w-1 cursor-col-resize touch-none border-0 bg-transparent forced-color-adjust-none after:absolute after:inset-y-0 data-vertical:w-1",
        // A quiet line while the header is hovered or focused, and always on touch; the handle's
        // own hover and a drag show the full-height ring line.
        "before:absolute before:inset-y-2 before:right-0 before:w-px before:bg-muted-foreground before:opacity-0 group-focus-within/header:before:opacity-100 group-hover/header:before:opacity-100 pointer-coarse:before:opacity-100",
        "hover:before:inset-y-0 hover:before:w-0.5 hover:before:bg-ring data-resizing:before:inset-y-0 data-resizing:before:w-0.5 data-resizing:before:bg-ring data-resizing:before:opacity-100 forced-colors:before:bg-[ButtonText] forced-colors:hover:before:bg-[Highlight]",
        // Header-edge target; coarse pointers get a hit area of at least 44px at any
        // root size. The row's last handle keeps its target inside the table, or it
        // would add scroll width.
        isLast
          ? "after:right-0 after:-left-2 pointer-coarse:after:left-auto pointer-coarse:after:w-tn-touch-fluid"
          : "after:-inset-x-2 pointer-coarse:after:inset-x-[calc((100%-var(--spacing-tn-touch-fluid))/2)]",
        // Opaque visible focus survives forced colours.
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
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
                getStartSize(leaf.column.id, leaf.column.getSize()) +
                  ((event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 32 : 8)) /
                    resizableLeaves.length,
              ]),
            ),
          }));
        }
      }}
    />
  );
}
