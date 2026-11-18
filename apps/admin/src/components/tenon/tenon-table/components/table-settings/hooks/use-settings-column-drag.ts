import { useMotionValue } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { flushSync } from "react-dom";

type Section = "start" | "center" | "end";
type DragOverlay = { id: string; width: number; height: number };
type Gesture = {
  id: string;
  section: Section;
  pointerId: number;
  origin: string[];
  startY: number;
  grabY: number;
  left: number;
  width: number;
  height: number;
  grip: HTMLElement;
  isDragging: boolean;
};

// Pointer coordinates paint MotionValues; React changes only at section-order crossings and drag edges.
export function useSettingsColumnDrag(
  scrollerRef: RefObject<HTMLDivElement | null>,
  sections: Record<Section, string[]>,
  onReorder: (section: Section, ids: string[]) => void,
  onDrop: (id: string, canceled: boolean) => void,
  onTap: (id: string, section: Section) => void,
) {
  const latest = useRef({ sections, onReorder, onDrop, onTap });
  const gesture = useRef<Gesture | undefined>(undefined);
  const [overlay, setOverlay] = useState<DragOverlay>();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  useLayoutEffect(() => {
    latest.current = { sections, onReorder, onDrop, onTap };
  });
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    // Natural slot positions ignore Motion's neighbor transforms during a swap.
    function slotTop(row: HTMLElement) {
      const parent = row.offsetParent;
      return parent instanceof HTMLElement
        ? parent.getBoundingClientRect().top + row.offsetTop
        : row.getBoundingClientRect().top;
    }
    function finish(canceled: boolean) {
      const current = gesture.current;
      if (!current) {
        return;
      }
      gesture.current = undefined;
      if (canceled && current.isDragging) {
        latest.current.onReorder(current.section, current.origin);
      }
      if (scroller?.hasPointerCapture?.(current.pointerId)) {
        scroller.releasePointerCapture(current.pointerId);
      }
      setOverlay(undefined);
      current.grip.focus({ preventScroll: true });
      if (current.isDragging) {
        latest.current.onDrop(current.id, canceled);
      } else if (!canceled) {
        latest.current.onTap(current.id, current.section);
      }
    }
    function move(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId || !scroller) {
        return;
      }
      if (!current.isDragging && Math.abs(event.clientY - current.startY) < 4) {
        return;
      }
      if (!current.isDragging) {
        current.isDragging = true;
        setOverlay({ id: current.id, width: current.width, height: current.height });
      }
      const bounds = scroller.getBoundingClientRect();
      if (event.clientY < bounds.top + 32) {
        scroller.scrollTop -= 12;
      } else if (event.clientY > bounds.bottom - 32) {
        scroller.scrollTop += 12;
      }
      x.set(current.left);
      y.set(event.clientY - current.grabY);
      const ids = latest.current.sections[current.section];
      const rows = [
        ...scroller.querySelectorAll<HTMLElement>(
          `[data-column-section="${current.section}"] [data-column-id]`,
        ),
      ];
      const from = ids.indexOf(current.id);
      let to = from;
      for (const [index, id] of ids.entries()) {
        if (id === current.id) {
          continue;
        }
        const row = rows.find((item) => item.dataset.columnId === id);
        if (!row) {
          continue;
        }
        const midpoint = slotTop(row) + row.offsetHeight / 2;
        if (index > from && event.clientY > midpoint) {
          to = index;
        } else if (index < from && event.clientY < midpoint && to === from) {
          to = index;
        }
      }
      if (to !== from) {
        const next = [...ids];
        next.splice(from, 1);
        next.splice(to, 0, current.id);
        flushSync(() => latest.current.onReorder(current.section, next));
      }
    }
    function release(event: PointerEvent) {
      if (event.pointerId === gesture.current?.pointerId) {
        move(event);
        finish(false);
      }
    }
    function cancel(event: PointerEvent) {
      if (event.pointerId === gesture.current?.pointerId) {
        finish(true);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && gesture.current) {
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(true);
      }
    }
    function blur() {
      finish(true);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    scroller.addEventListener("lostpointercapture", cancel);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", blur);
    return () => {
      // Unmount cancels the visual only; reorders written during the drag stay saved.
      gesture.current = undefined;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      scroller.removeEventListener("lostpointercapture", cancel);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", blur);
    };
  }, [scrollerRef, x, y]);
  // Only the grip reserves touch scrolling; every other list surface retains native scrolling.
  function begin(event: ReactPointerEvent<HTMLElement>, id: string, section: Section) {
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }
    const row = event.currentTarget.closest<HTMLElement>("[data-column-id]");
    const scroller = scrollerRef.current;
    if (!row || !scroller || gesture.current) {
      return;
    }
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const bounds = row.getBoundingClientRect();
    gesture.current = {
      id,
      section,
      pointerId: event.pointerId,
      origin: [...latest.current.sections[section]],
      startY: event.clientY,
      grabY: event.clientY - bounds.top,
      left: bounds.left,
      width: bounds.width,
      height: bounds.height,
      grip: event.currentTarget,
      isDragging: false,
    };
    x.set(bounds.left);
    y.set(bounds.top);
    scroller.setPointerCapture?.(event.pointerId);
  }
  return { overlay, x, y, begin };
}
