import { animate, useMotionValue } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { flushSync } from "react-dom";

import { useMediaQuery } from "#/hooks/use-media-query.ts";

import { ORDER_LINE_EASE } from "../constants/form-list-demo.constants.ts";

// The lifted copy settles with the same 180ms glide as its neighbours.
const SETTLE = { duration: 0.18, ease: ORDER_LINE_EASE };

// A preview is key order only: the native model keeps its order until a drop commits one move.
type DragSession = {
  token: object;
  key: string;
  origin: readonly string[];
  order: readonly string[];
  structure: string;
  height: number;
  isSettling: boolean;
};
type Gesture = {
  token: object;
  key: string;
  pointerId: number;
  startY: number;
  grabY: number;
  height: number;
  // The nearest scrolling ancestor, or the window when none scrolls.
  scroller: HTMLElement | undefined;
  isDragging: boolean;
};

// Modelled on the table settings column drag: the handle starts it after 4px, the row leaves its
// slot, a lifted copy follows the pointer between the first and last slot, and neighbours glide.
// Within 32px of the scroller's top or bottom edge each move scrolls it 12px.
// Escape, pointercancel, lost capture and window blur cancel; late callbacks of an ended session
// do nothing. Structure changes from outside, such as a reset, end the preview at once.
export function useOrderLineDrag({
  listRef,
  keys,
  isEnabled,
  onDrop,
  onSettle,
}: {
  listRef: RefObject<HTMLElement | null>;
  keys: readonly string[];
  isEnabled: boolean;
  onDrop: (key: string, destination: number) => void;
  // Called when a drop or cancel finishes, so the caller can return focus to that row's handle.
  onSettle: (key: string) => void;
}) {
  const isReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [stored, setSession] = useState<DragSession>();
  const structure = keys.join("|");
  // An outside structural change, a reset included, or lost edit availability ends the preview;
  // the pointer still held from it then does nothing until it is released.
  const session = stored && stored.structure === structure && isEnabled ? stored : undefined;
  if (stored && !session) {
    setSession(undefined);
  }
  const gesture = useRef<Gesture | undefined>(undefined);
  const latest = useRef({ keys, onDrop, onSettle, isReducedMotion, session });
  const y = useMotionValue(0);
  useLayoutEffect(() => {
    latest.current = { keys, onDrop, onSettle, isReducedMotion, session };
    if (!session) {
      y.stop();
    }
  });
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    function update(next: DragSession | undefined) {
      latest.current.session = next;
      flushSync(() => setSession(next));
    }
    function lines() {
      return [...(list?.querySelectorAll<HTMLElement>("[data-line-key]") ?? [])];
    }
    // Slot positions ignore the glide transforms, so a crossing does not flicker mid-animation.
    function slotTop(line: HTMLElement) {
      const parent = line.offsetParent;
      return parent instanceof HTMLElement
        ? parent.getBoundingClientRect().top + line.offsetTop
        : line.getBoundingClientRect().top;
    }
    function move(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId || !list) {
        return;
      }
      if (!current.isDragging) {
        if (Math.abs(event.clientY - current.startY) < 4) {
          return;
        }
        current.isDragging = true;
        const origin = [...latest.current.keys];
        update({
          token: current.token,
          key: current.key,
          origin,
          order: origin,
          structure: origin.join("|"),
          height: current.height,
          isSettling: false,
        });
      }
      const active = latest.current.session;
      if (!active || active.token !== current.token || active.isSettling) {
        return;
      }
      // Scroll first: the copy and the swap below read the slots where the scroll left them.
      const edges = current.scroller?.getBoundingClientRect() ?? {
        top: 0,
        bottom: window.innerHeight,
      };
      if (event.clientY < edges.top + 32) {
        scrollStep(current.scroller, -12);
      } else if (event.clientY > edges.bottom - 32) {
        scrollStep(current.scroller, 12);
      }
      const slots = lines();
      const first = slots[0];
      const last = slots.at(-1);
      if (!first || !last) {
        return;
      }
      // The lifted copy stays between the first and last slot, clear of the list footer.
      const top = event.clientY - current.grabY - list.getBoundingClientRect().top;
      y.set(Math.min(Math.max(top, first.offsetTop), last.offsetTop));
      const from = active.order.indexOf(current.key);
      let to = from;
      for (const [index, key] of active.order.entries()) {
        const slot = slots.find((line) => line.dataset.lineKey === key);
        if (key === current.key || !slot) {
          continue;
        }
        const middle = slotTop(slot) + slot.offsetHeight / 2;
        if (index > from && event.clientY > middle) {
          to = index;
        } else if (index < from && event.clientY < middle && to === from) {
          to = index;
        }
      }
      if (to !== from) {
        const order = active.order.filter((key) => key !== current.key);
        order.splice(to, 0, current.key);
        update({ ...active, order });
      }
    }
    function finish(canceled: boolean) {
      const current = gesture.current;
      gesture.current = undefined;
      if (current && list?.hasPointerCapture?.(current.pointerId)) {
        list.releasePointerCapture(current.pointerId);
      }
      const active = latest.current.session;
      if (!current?.isDragging || !active || active.token !== current.token) {
        return;
      }
      const order = canceled ? active.origin : active.order;
      update({ ...active, order, isSettling: true });
      // The copy settles into the slot, then the row takes its place; a cancel returns it home.
      const done = () => {
        if (latest.current.session?.token !== current.token) {
          return;
        }
        latest.current.onSettle(current.key);
        if (!canceled) {
          latest.current.onDrop(current.key, order.indexOf(current.key));
        }
        update(undefined);
      };
      const slot = lines().find((line) => line.dataset.lineKey === current.key);
      if (!slot || latest.current.isReducedMotion) {
        done();
        return;
      }
      void animate(y, slot.offsetTop, SETTLE).then(done);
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
    list.addEventListener("lostpointercapture", cancel);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", blur);
    return () => {
      // Unmounting ends the session too, so a settle still running cannot drop afterwards.
      gesture.current = undefined;
      latest.current.session = undefined;
      y.stop();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      list.removeEventListener("lostpointercapture", cancel);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", blur);
    };
  }, [listRef, y]);
  // Only the handle starts a drag and reserves touch scrolling; inputs keep their own gestures.
  function begin(event: ReactPointerEvent<HTMLElement>, key: string) {
    const list = listRef.current;
    const line = event.currentTarget.closest<HTMLElement>("[data-line-key]");
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      !isEnabled ||
      !list ||
      !line ||
      gesture.current ||
      latest.current.session
    ) {
      return;
    }
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    gesture.current = {
      token: {},
      key,
      pointerId: event.pointerId,
      startY: event.clientY,
      grabY: event.clientY - line.getBoundingClientRect().top,
      height: line.offsetHeight,
      scroller: findScroller(list),
      isDragging: false,
    };
    y.set(line.offsetTop);
    list.setPointerCapture?.(event.pointerId);
  }
  // A business submit or reset ends any preview before it reads the canonical order.
  function cancel() {
    gesture.current = undefined;
    latest.current.session = undefined;
    y.stop();
    setSession(undefined);
  }
  return {
    order: session?.order ?? keys,
    draggedKey: session?.key,
    draggedHeight: session?.height,
    isActive: session !== undefined,
    isReducedMotion,
    y,
    begin,
    cancel,
  };
}

// Admin scrolls its content area or its frame, depending on the layout; a page without either
// scrolls the window.
function findScroller(element: HTMLElement) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
  }
  return undefined;
}
function scrollStep(scroller: HTMLElement | undefined, delta: number) {
  if (scroller) {
    scroller.scrollTop += delta;
    return;
  }
  window.scrollBy(0, delta);
}
