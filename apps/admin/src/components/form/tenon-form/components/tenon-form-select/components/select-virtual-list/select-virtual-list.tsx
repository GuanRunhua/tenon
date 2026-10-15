import type { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import type { Range } from "@tanstack/react-virtual";
import { useImperativeHandle, useRef, useState } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";

import {
  SELECT_VIRTUAL_LIST_PADDING_PX,
  SELECT_VIRTUAL_OVERSCAN,
  SELECT_VIRTUAL_ROW_ESTIMATE_PX,
} from "../../constants/tenon-form-select.constants.ts";

// What a virtual row passes to its Combobox item: the index Base UI navigates by and TanStack
// measures by, its place in the whole list for assistive technology, and its position.
export type SelectVirtualRowProps = {
  index: number;
  "data-index": number;
  "aria-posinset": number;
  "aria-setsize": number;
  ref: (element: Element | null) => void;
  style: CSSProperties;
};
// How the Select steers its virtual list: Base UI reports each highlight change, and a typed search
// starts again from the first row.
export type SelectVirtualListHandle = {
  highlight: (
    index: number | undefined,
    reason: ComboboxPrimitive.Root.HighlightEventReason,
  ) => void;
  scrollToTop: () => void;
};
type SelectVirtualListProps<Row> = {
  rows: readonly Row[];
  getRowKey: (row: Row) => string;
  renderRow: (row: Row, rowProps: SelectVirtualRowProps) => ReactNode;
  ref: Ref<SelectVirtualListHandle>;
};

// Renders only the rows near the visible part of the menu list. The ComboboxList around the rows
// stays the only scroll element, rows measure themselves so rich labels fit, and the highlighted
// row stays rendered wherever the list scrolls, because the input's aria-activedescendant and
// Enter both reach it by its element.
export function SelectVirtualList<Row>({
  rows,
  getRowKey,
  renderRow,
  ref,
}: SelectVirtualListProps<Row>) {
  const rowsRef = useRef<HTMLDivElement>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>();
  const virtualizer = useVirtualizer({
    count: rows.length,
    // The rows' box sits directly in the ComboboxList, which scrolls it.
    getScrollElement: () => rowsRef.current?.parentElement ?? null,
    estimateSize: () => SELECT_VIRTUAL_ROW_ESTIMATE_PX,
    // Measured heights follow their rows through searches and later pages.
    getItemKey: (index) => {
      const row = rows[index];
      return row === undefined ? index : getRowKey(row);
    },
    overscan: SELECT_VIRTUAL_OVERSCAN,
    // The list drops its own block padding in this mode; the rows' box keeps the same space.
    paddingStart: SELECT_VIRTUAL_LIST_PADDING_PX,
    paddingEnd: SELECT_VIRTUAL_LIST_PADDING_PX,
    scrollPaddingStart: SELECT_VIRTUAL_LIST_PADDING_PX,
    scrollPaddingEnd: SELECT_VIRTUAL_LIST_PADDING_PX,
    rangeExtractor: (range) => keepHighlightedRow(range, highlightedIndex),
  });
  useImperativeHandle(
    ref,
    () => ({
      highlight(index, reason) {
        setHighlightedIndex(index);
        // Arrow keys, including the wrap from one end to the other, and the highlight an opening
        // restores bring their row into view; a pointer highlights a row it already shows. Base UI
        // reports the highlight before it renders, so the scroll waits for this task to finish.
        if (index !== undefined && reason !== "pointer") {
          queueMicrotask(() => virtualizer.scrollToIndex(index));
        }
      },
      scrollToTop() {
        virtualizer.scrollToOffset(0);
      },
    }),
    [virtualizer],
  );
  // The box stays mounted while the menu is open, so the virtualizer keeps following the list's
  // scrolling between searches; with no rows it takes no space, as an empty plain list does.
  return (
    <div
      ref={rowsRef}
      role="presentation"
      className="relative w-full"
      style={{ height: rows.length === 0 ? 0 : virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => {
        const row = rows[item.index];
        return (
          row !== undefined &&
          renderRow(row, {
            index: item.index,
            "data-index": item.index,
            "aria-posinset": item.index + 1,
            "aria-setsize": rows.length,
            ref: virtualizer.measureElement,
            style: {
              position: "absolute",
              top: 0,
              left: 0,
              transform: `translateY(${item.start}px)`,
            },
          })
        );
      })}
    </div>
  );
}

// TanStack's window of rows plus the highlighted row, in list order.
function keepHighlightedRow(range: Range, highlightedIndex: number | undefined) {
  const indexes = defaultRangeExtractor(range);
  if (
    highlightedIndex === undefined ||
    highlightedIndex >= range.count ||
    indexes.includes(highlightedIndex)
  ) {
    return indexes;
  }
  return [...indexes, highlightedIndex].toSorted((first, second) => first - second);
}
