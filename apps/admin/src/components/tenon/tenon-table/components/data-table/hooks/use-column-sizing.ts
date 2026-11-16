import { functionalUpdate } from "@tanstack/react-table";
import type { ColumnSizingState, columnResizingState, Updater } from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import type { useTableSettings } from "../../../hooks/use-table-settings.ts";
import {
  getAppliedTablePinning,
  reconcileTableSettings,
} from "../../../utils/table-settings.util.ts";

function hasSameSizing(previousSizes: ColumnSizingState, nextSizes: ColumnSizingState) {
  return Object.keys({ ...previousSizes, ...nextSizes }).every(
    (id) => previousSizes[id] === nextSizes[id],
  );
}

// Preview native resize updates live while persisting only the completed gesture.
export function useColumnSizing(
  settings: Pick<ReturnType<typeof useTableSettings>, "value" | "defaults" | "update">,
  width: number,
  renderedHidden?: readonly string[],
  disabled = false,
  table?: RefObject<HTMLTableElement | null>,
) {
  // Not a parameter default: React Compiler cannot reorder a member expression there.
  const hidden = renderedHidden ?? settings.value.hidden;
  const [liveSizes, setLiveSizes] = useState<ColumnSizingState | undefined>();
  const [resizing, setResizing] = useState(getDefaultColumnResizingState);
  const resizingRef = useRef(resizing);
  const interruptedGestureRef = useRef<columnResizingState | undefined>(undefined);
  const sizesRef = useRef(settings.value.sizes);
  const didResizeRef = useRef(false);
  const gestureRef = useRef<ColumnSizingState | undefined>(undefined);
  const sizes = disabled ? settings.value.sizes : (liveSizes ?? settings.value.sizes);
  const presentation = { ...settings.value, hidden: [...hidden], sizes };
  // The pins that fit a width, so the table can test an observed width without rendering it.
  function getPinning(at: number) {
    return getAppliedTablePinning(presentation, at);
  }
  const applied = getPinning(width);
  // The fill column shows more than its size, so a resize starts from the width it shows, never
  // below its size, which layout rounding can shave.
  function getStartSize(id: string, size: number) {
    const fill = table?.current?.querySelector<HTMLTableColElement>("col[data-fill]");
    return id === fill?.dataset.fill ? Math.max(size, fill.getBoundingClientRect().width) : size;
  }
  const renderedSizesRef = useRef(sizes);
  // Native sizing calls every move; browser persistence waits until its resizing state ends.
  function changeSizes(updater: Updater<ColumnSizingState>) {
    if (disabled || interruptedGestureRef.current) {
      return;
    }
    const rendered = renderedSizesRef.current;
    const updated = { ...functionalUpdate(updater, rendered) };
    // Zero movement or a return to origin restores the saved sizes, never native rounding or the
    // fill column's shown width.
    if (resizingRef.current.isResizingColumn && resizingRef.current.deltaOffset === 0) {
      for (const [id, size] of resizingRef.current.columnSizingStart) {
        updated[id] = gestureRef.current?.[id] ?? size;
      }
    }
    const nextSizes = { ...sizesRef.current };
    let hasChanges = false;
    for (const column of settings.defaults.columns) {
      const size = updated[column.id];
      if (size === rendered[column.id]) {
        continue;
      }
      hasChanges = true;
      if (size === undefined) {
        delete nextSizes[column.id];
      } else {
        nextSizes[column.id] = size;
      }
    }
    if (!hasChanges) {
      return;
    }
    const next = reconcileTableSettings(settings.defaults, {
      ...settings.value,
      sizes: nextSizes,
    }).sizes;
    if (hasSameSizing(sizesRef.current, next)) {
      return;
    }
    sizesRef.current = next;
    if (resizingRef.current.isResizingColumn) {
      didResizeRef.current = true;
      setLiveSizes(next);
    } else {
      settings.update({ ...settings.value, sizes: next });
    }
  }
  // TanStack owns mouse/touch listeners and release; commit their final clamped size once.
  function changeResizing(updater: Updater<columnResizingState>) {
    // Native listeners retain their gesture until mouseup/touchend/cancel, even after unlock.
    if (interruptedGestureRef.current) {
      const next = functionalUpdate(updater, interruptedGestureRef.current);
      interruptedGestureRef.current = next.isResizingColumn ? next : undefined;
      return;
    }
    if (disabled) {
      return;
    }
    let next = functionalUpdate(updater, resizingRef.current);
    if (!resizingRef.current.isResizingColumn && next.isResizingColumn) {
      gestureRef.current = sizesRef.current;
      // Group gestures resize only visible, enabled leaves, using their rendered starting widths.
      const leaves = next.columnSizingStart
        .filter(([id]) =>
          settings.defaults.columns.some(
            (column) => column.id === id && column.canResize && !hidden.includes(id),
          ),
        )
        .map(([id, size]): [string, number] => [id, getStartSize(id, size)]);
      next = {
        ...next,
        columnSizingStart: leaves,
        startSize: leaves.reduce((sum, [, size]) => sum + size, 0),
      };
      didResizeRef.current = false;
    }
    const ended = resizingRef.current.isResizingColumn && !next.isResizingColumn;
    resizingRef.current = next;
    setResizing(next);
    if (ended) {
      const started = gestureRef.current;
      if (didResizeRef.current && started && !hasSameSizing(started, sizesRef.current)) {
        settings.update({ ...settings.value, sizes: sizesRef.current });
      }
      setLiveSizes(undefined);
      gestureRef.current = undefined;
    }
  }
  useLayoutEffect(() => {
    if (disabled && resizingRef.current.isResizingColumn) {
      interruptedGestureRef.current = resizingRef.current;
      const idle = getDefaultColumnResizingState();
      resizingRef.current = idle;
      didResizeRef.current = false;
      gestureRef.current = undefined;
      setResizing(idle);
      setLiveSizes(undefined);
      // A removed touch handle cannot bubble its cancel to TanStack's document listeners.
      document.dispatchEvent(new Event("touchcancel"));
    }
    if (!resizingRef.current.isResizingColumn) {
      sizesRef.current = settings.value.sizes;
    }
    renderedSizesRef.current = sizes;
  }, [disabled, settings.value.sizes, sizes]);
  return { sizes, resizing, applied, changeSizes, changeResizing, getPinning, getStartSize };
}
