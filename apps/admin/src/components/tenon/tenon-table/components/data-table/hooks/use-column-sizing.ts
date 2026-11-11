import { functionalUpdate } from "@tanstack/react-table";
import type { ColumnSizingState, columnResizingState, Updater } from "@tanstack/react-table";
import { getDefaultColumnResizingState } from "@tanstack/react-table/static-functions";
import { useLayoutEffect, useRef, useState } from "react";

import type { useTableSettings } from "../../../hooks/use-table-settings.ts";
import {
  getAppliedTablePinning,
  reconcileTableSettings,
} from "../../../utils/table-settings.util.ts";
import { getTableColumnSizes } from "../utils/column-layout.util.ts";

// Pixel and intent equality both matter: choosing an exact default can still lock a grown column.
function hasSameSizing(
  previousSizes: ColumnSizingState,
  nextSizes: ColumnSizingState,
  previousResized: readonly string[],
  nextResized: readonly string[],
) {
  return (
    Object.keys({ ...previousSizes, ...nextSizes }).every(
      (id) => previousSizes[id] === nextSizes[id],
    ) &&
    previousResized.length === nextResized.length &&
    previousResized.every((id) => nextResized.includes(id))
  );
}

// Preview native resize updates live while persisting only the completed gesture.
export function useColumnSizing(
  settings: ReturnType<typeof useTableSettings>,
  width: number,
  renderedHidden?: readonly string[],
  disabled = false,
) {
  // Not a parameter default: React Compiler cannot reorder a member expression there.
  const hidden = renderedHidden ?? settings.value.hidden;
  const [liveSizes, setLiveSizes] = useState<ColumnSizingState | undefined>();
  const [liveResized, setLiveResized] = useState<readonly string[] | undefined>();
  const [resizing, setResizing] = useState(getDefaultColumnResizingState);
  const resizingRef = useRef(resizing);
  const interruptedGestureRef = useRef<columnResizingState | undefined>(undefined);
  const sizesRef = useRef(settings.value.sizes);
  const resized = disabled ? settings.value.resized : (liveResized ?? settings.value.resized);
  const resizedRef = useRef(resized);
  const didResizeRef = useRef(false);
  const gestureRef = useRef<{ sizes: ColumnSizingState; resized: readonly string[] } | undefined>(
    undefined,
  );
  const baseSizes = disabled ? settings.value.sizes : (liveSizes ?? settings.value.sizes);
  const presentation = { ...settings.value, hidden: [...hidden] };
  // The pins and sizes at any width from the current settings, so the table can follow a moving
  // width outside React.
  function getLayout(at: number) {
    const pinned = getAppliedTablePinning({ ...presentation, sizes: baseSizes }, at);
    return {
      applied: pinned,
      sizes: getTableColumnSizes(
        settings.defaults,
        { ...presentation, sizes: baseSizes, pinning: pinned.pinning },
        at,
        resized,
      ),
    };
  }
  const { applied, sizes } = getLayout(width);
  const renderedSizesRef = useRef(sizes);
  // Native sizing calls every move; browser persistence waits until its resizing state ends.
  function changeSizes(updater: Updater<ColumnSizingState>) {
    if (disabled || interruptedGestureRef.current) {
      return;
    }
    const rendered = renderedSizesRef.current;
    const updated = { ...functionalUpdate(updater, rendered) };
    // Native rounding must not turn zero movement or a return to origin into a fractional edit.
    if (resizingRef.current.isResizingColumn && resizingRef.current.deltaOffset === 0) {
      for (const [id, size] of resizingRef.current.columnSizingStart) {
        updated[id] = size;
      }
    }
    const nextSizes = { ...sizesRef.current };
    const nextResized = new Set(resizedRef.current);
    let hasChanges = false;
    for (const column of settings.defaults.columns) {
      const size = updated[column.id];
      if (size === rendered[column.id]) {
        continue;
      }
      hasChanges = true;
      if (size === undefined) {
        delete nextSizes[column.id];
        nextResized.delete(column.id);
      } else {
        nextSizes[column.id] = size;
        nextResized.add(column.id);
      }
    }
    if (!hasChanges) {
      return;
    }
    const next = reconcileTableSettings(settings.defaults, {
      ...settings.value,
      sizes: nextSizes,
    }).sizes;
    if (hasSameSizing(sizesRef.current, next, resizedRef.current, [...nextResized])) {
      return;
    }
    sizesRef.current = next;
    resizedRef.current = [...nextResized];
    if (resizingRef.current.isResizingColumn) {
      didResizeRef.current = true;
      setLiveSizes(next);
      setLiveResized(resizedRef.current);
    } else {
      settings.update({ ...settings.value, sizes: next }, resizedRef.current);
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
      gestureRef.current = { sizes: sizesRef.current, resized: resizedRef.current };
      // Group gestures resize only visible, enabled leaves, using their rendered starting widths.
      const leaves = next.columnSizingStart.filter(([id]) =>
        settings.defaults.columns.some(
          (column) => column.id === id && column.canResize && !hidden.includes(id),
        ),
      );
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
      if (
        didResizeRef.current &&
        started &&
        !hasSameSizing(started.sizes, sizesRef.current, started.resized, resizedRef.current)
      ) {
        settings.update({ ...settings.value, sizes: sizesRef.current }, resizedRef.current);
      }
      setLiveSizes(undefined);
      setLiveResized(undefined);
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
      setLiveResized(undefined);
      // A removed touch handle cannot bubble its cancel to TanStack's document listeners.
      document.dispatchEvent(new Event("touchcancel"));
    }
    if (!resizingRef.current.isResizingColumn) {
      sizesRef.current = settings.value.sizes;
      resizedRef.current = resized;
    }
    renderedSizesRef.current = sizes;
  }, [disabled, settings.value.sizes, resized, sizes]);
  return { sizes, resizing, applied, changeSizes, changeResizing, getLayout };
}
