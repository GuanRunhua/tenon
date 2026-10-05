import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { usePageTabsStore } from "#/hooks/use-page-tabs.ts";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import {
  HOME_TAB,
  TAB_CLICK_SUPPRESS_MS,
  TAB_DIRECTION_THRESHOLD,
  TAB_DRAG_THRESHOLD,
  TAB_EDGE_SPEED,
  TAB_EDGE_ZONE,
  TAB_FRAME_CAP_MS,
  TAB_HOLD_DURATION_MS,
  TAB_TOUCH_SLOP,
} from "#/lib/constants/tabs.constants.ts";
import type { PageTabView } from "#/lib/types/tabs.types.ts";
import { getTabSelector } from "#/lib/utils/tabs-router.util.ts";

type DragOverlay = {
  phase: "dragging" | "settling";
  token: number;
  tab: PageTabView;
  width: number;
  height: number;
  left: number;
  top: number;
  targetLeft?: number;
  targetTop?: number;
};
type Gesture = {
  tab: PageTabView;
  element: HTMLElement;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  x: number;
  y: number;
  grabOffset: number;
  width: number;
  height: number;
  top: number;
  direction: number;
  isArmed: boolean;
  isDragging: boolean;
  // Where the finger rested when the hold armed; touch sorting starts from there, not the touch start.
  holdX: number;
  holdY: number;
  // The control focused when sorting began; moving its tab in the DOM can blur it.
  focused?: HTMLElement;
  timer?: ReturnType<typeof setTimeout>;
  captureElement?: HTMLElement;
  lastFrame: number;
  onHoldRelease: () => void;
};
type DragHandlers = {
  begin: (
    event: ReactPointerEvent<HTMLElement>,
    tab: PageTabView,
    onHoldRelease: () => void,
  ) => void;
  isTouchMenu: (event: MouseEvent, path: string) => boolean;
  end: () => void;
  clearTouchOrigin: () => void;
  paint: () => void;
};

// Layout offsets omit Motion's neighbor transforms, so animation never changes the sorting threshold.
function readLayout(element: HTMLElement) {
  const parent = element.offsetParent;
  if (!(parent instanceof HTMLElement)) {
    return undefined;
  }
  const bounds = parent.getBoundingClientRect();
  return {
    left: bounds.left + element.offsetLeft,
    top: bounds.top + element.offsetTop,
    width: element.offsetWidth,
  };
}

export type TabDrag = ReturnType<typeof useTabDrag>;
export type TabDragActions = TabDrag["actions"];

// The fixed visual, sorting and edge scroll have one owner. Native quick swipes never start its rAF.
export function useTabDrag(scrollerRef: RefObject<HTMLDivElement | null>) {
  const store = usePageTabsStore();
  const [overlay, setOverlay] = useState<DragOverlay>();
  const [armedPath, setArmedPath] = useState<string>();
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const overlayState = useRef<DragOverlay | undefined>(undefined);
  const serial = useRef(0);
  const handlers = useRef<DragHandlers | undefined>(undefined);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) {
      return;
    }
    let gesture: Gesture | undefined;
    let frame = 0;
    let touchOrigin: { path: string; isReserved: boolean; until: number } | undefined;
    let suppressedClick: { path: string; until: number } | undefined;
    const touches = new Set<number>();

    // Invalidate a previous landing animation before another pointer gesture can begin.
    function clearOverlay() {
      serial.current += 1;
      overlayState.current = undefined;
      setOverlay(undefined);
    }

    // No ancestor scroll value enters the fixed overlay's viewport coordinates.
    function paint() {
      if (gesture?.isDragging && overlayRef.current) {
        overlayRef.current.style.transform = `translate3d(${gesture.x - gesture.grabOffset}px, ${gesture.top}px, 0)`;
      }
    }

    // One adjacent swap keeps Home pinned. It commits synchronously, so the next comparison and a
    // release both measure the new order; it reports whether the order changed.
    function reorder(current: Gesture) {
      if (!current.direction) {
        return false;
      }
      const before = store.getState().tabs;
      const tabs = before.filter((tab) => tab.path !== HOME_TAB.path);
      const index = tabs.findIndex((tab) => tab.path === current.tab.path);
      const neighborIndex = index + current.direction;
      const neighbor = tabs[neighborIndex];
      if (index < 0 || !neighbor) {
        return false;
      }
      const element = scroller?.querySelector<HTMLElement>(getTabSelector(neighbor.path));
      const layout = element && readLayout(element);
      if (!layout) {
        return false;
      }
      const midpoint = layout.left + layout.width / 2;
      const left = current.x - current.grabOffset;
      const edge = current.direction > 0 ? left + current.width : left;
      if (current.direction > 0 ? edge <= midpoint : edge >= midpoint) {
        return false;
      }
      const paths = tabs.map((tab) => tab.path);
      paths[index] = neighbor.path;
      paths[neighborIndex] = current.tab.path;
      flushSync(() => store.getState().reorderTabs(paths));
      return store.getState().tabs !== before;
    }

    // Scroll is capped before measuring neighbors; the independent overlay remains attached to the pointer.
    function tick(timestamp: number) {
      frame = 0;
      if (!gesture?.isDragging || !scroller) {
        return;
      }
      const { isBusy, tabs } = store.getState();
      if (
        !scroller.isConnected ||
        scroller.getClientRects().length === 0 ||
        isBusy ||
        !tabs.some((tab) => tab.path === gesture?.tab.path)
      ) {
        finish(false);
        return;
      }
      const interval = Math.max(0, timestamp - gesture.lastFrame);
      gesture.lastFrame = timestamp;
      const bounds = scroller.getBoundingClientRect();
      const leftDistance = gesture.x - Math.max(0, bounds.left);
      const rightDistance = Math.min(window.innerWidth, bounds.right) - gesture.x;
      let speed = 0;
      if (leftDistance < TAB_EDGE_ZONE) {
        speed = -TAB_EDGE_SPEED * Math.min(1, Math.max(0, 1 - leftDistance / TAB_EDGE_ZONE)) ** 2;
      } else if (rightDistance < TAB_EDGE_ZONE) {
        speed = TAB_EDGE_SPEED * Math.min(1, Math.max(0, 1 - rightDistance / TAB_EDGE_ZONE)) ** 2;
      }
      if (speed) {
        const before = scroller.scrollLeft;
        scroller.scrollLeft = Math.max(
          0,
          Math.min(
            scroller.scrollWidth - scroller.clientWidth,
            before + (speed * Math.min(interval, TAB_FRAME_CAP_MS)) / 1000,
          ),
        );
        // Only real scrolling steers sorting; at a limit the pointer's own movement still decides.
        if (scroller.scrollLeft !== before) {
          gesture.direction = Math.sign(speed);
        }
      }
      paint();
      reorder(gesture);
      frame = requestAnimationFrame(tick);
    }

    // Capture belongs to the stable scroller; the original tab stays as the placeholder.
    function startDrag(current: Gesture) {
      if (gesture !== current || current.isDragging || !scroller) {
        return;
      }
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && current.element.contains(focused)) {
        current.focused = focused;
      }
      const bounds = current.element.getBoundingClientRect();
      current.grabOffset = current.startX - bounds.left;
      current.width = bounds.width;
      current.height = bounds.height;
      current.top = bounds.top;
      current.isDragging = true;
      current.lastFrame = performance.now();
      const next: DragOverlay = {
        phase: "dragging",
        token: ++serial.current,
        tab: current.tab,
        width: bounds.width,
        height: bounds.height,
        left: current.x - current.grabOffset,
        top: bounds.top,
      };
      overlayState.current = next;
      setOverlay(next);
      document.body.classList.add("page-tab-dragging");
      current.captureElement = scroller;
      scroller.setPointerCapture(current.pointerId);
      frame = requestAnimationFrame(tick);
    }

    // All exits release timers, capture and rAF; only an ordinary release animates into the final slot.
    function finish(shouldLand: boolean) {
      const current = gesture;
      if (!current) {
        return;
      }
      clearTimeout(current.timer);
      cancelAnimationFrame(frame);
      frame = 0;
      if (shouldLand && current.isDragging) {
        paint();
        // A fast release can pass several neighbors after the last frame; land in the final slot.
        while (reorder(current)) {
          // Each pass commits one swap.
        }
      }
      // React moves a tab to the right by reinserting it, which blurs the control it contains.
      if (current.focused?.isConnected && document.activeElement === document.body) {
        current.focused.focus({ preventScroll: true });
      }
      const from = overlayRef.current?.getBoundingClientRect();
      gesture = undefined;
      setArmedPath(undefined);
      document.body.classList.remove("page-tab-dragging");
      if (current.captureElement?.hasPointerCapture(current.pointerId)) {
        current.captureElement.releasePointerCapture(current.pointerId);
      }
      if (current.isArmed || current.isDragging) {
        suppressedClick = {
          path: current.tab.path,
          until: performance.now() + TAB_CLICK_SUPPRESS_MS,
        };
      }
      if (touchOrigin) {
        touchOrigin.until = performance.now() + TAB_CLICK_SUPPRESS_MS;
      }
      // A finger that held still and lifted asks for the tab's menu instead of sorting.
      if (shouldLand && current.isArmed && !current.isDragging) {
        current.onHoldRelease();
      }
      if (!shouldLand || !current.isDragging || matchMedia(REDUCED_MOTION_QUERY).matches || !from) {
        clearOverlay();
        return;
      }
      const element = scroller?.querySelector<HTMLElement>(getTabSelector(current.tab.path));
      const destination = element && readLayout(element);
      if (!destination) {
        clearOverlay();
        return;
      }
      const next: DragOverlay = {
        phase: "settling",
        token: ++serial.current,
        tab: current.tab,
        width: current.width,
        height: current.height,
        left: from.left,
        top: from.top,
        targetLeft: destination.left,
        targetTop: destination.top,
      };
      overlayState.current = next;
      setOverlay(next);
    }

    // Touch keeps native pan-x until a still-valid hold reserves the gesture for sorting or its menu.
    function begin(
      event: ReactPointerEvent<HTMLElement>,
      tab: PageTabView,
      onHoldRelease: () => void,
    ) {
      if (
        tab.path === HOME_TAB.path ||
        store.getState().isBusy ||
        event.button !== 0 ||
        (event.target instanceof Element && event.target.closest("[data-tab-close]"))
      ) {
        return;
      }
      const native = event.nativeEvent;
      if (!native.isPrimary || (native.pointerType === "touch" && touches.size !== 1)) {
        return;
      }
      finish(false);
      clearOverlay();
      const current: Gesture = {
        tab,
        element: event.currentTarget,
        pointerId: native.pointerId,
        pointerType: native.pointerType,
        startX: native.clientX,
        startY: native.clientY,
        x: native.clientX,
        y: native.clientY,
        grabOffset: 0,
        width: 0,
        height: 0,
        top: 0,
        isArmed: false,
        isDragging: false,
        direction: 0,
        holdX: native.clientX,
        holdY: native.clientY,
        lastFrame: 0,
        onHoldRelease,
      };
      gesture = current;
      if (native.pointerType !== "touch") {
        return;
      }
      touchOrigin = { path: tab.path, isReserved: false, until: Infinity };
      current.timer = setTimeout(() => {
        if (
          gesture !== current ||
          touches.size !== 1 ||
          current.element.getClientRects().length === 0
        ) {
          finish(false);
          return;
        }
        current.isArmed = true;
        current.holdX = current.x;
        current.holdY = current.y;
        if (touchOrigin) {
          touchOrigin.isReserved = true;
        }
        setArmedPath(tab.path);
      }, TAB_HOLD_DURATION_MS);
    }

    // The listener exists before gestures; canceling pending native scrolling would break quick swipes.
    function onTouch(event: TouchEvent) {
      if (event.type === "touchstart" && event.touches.length > 1) {
        finish(false);
      }
      if (
        event.type === "touchmove" &&
        gesture?.isArmed &&
        event.touches.length === 1 &&
        event.cancelable
      ) {
        event.preventDefault();
      }
      if (
        event.type === "touchcancel" ||
        (event.type === "touchend" && event.touches.length === 0)
      ) {
        // A held finger sorted or opened the menu; its compatibility click would activate the tab.
        if (
          event.type === "touchend" &&
          touchOrigin?.isReserved &&
          performance.now() < touchOrigin.until &&
          event.cancelable
        ) {
          event.preventDefault();
        }
        finish(false);
      }
    }

    // Window capture still observes release/cancellation when a descendant stops bubbling.
    function onPointer(event: PointerEvent) {
      if (event.type === "pointerdown") {
        suppressedClick = undefined;
        // Every press starts a new gesture; this capture listener runs before a tab's own handler,
        // which reserves a fresh touch origin only for a sortable tab.
        touchOrigin = undefined;
        if (event.pointerType === "touch") {
          touches.add(event.pointerId);
          if (touches.size > 1) {
            finish(false);
          }
        }
        return;
      }
      const current = gesture;
      if (
        current?.pointerId === event.pointerId &&
        (event.type === "pointermove" || event.type === "pointerup")
      ) {
        const movement = event.clientX - current.x;
        if (Math.abs(movement) > TAB_DIRECTION_THRESHOLD) {
          current.direction = Math.sign(movement);
        }
        current.x = event.clientX;
        current.y = event.clientY;
        const isTouch = current.pointerType === "touch";
        const distance = Math.hypot(current.x - current.startX, current.y - current.startY);
        const heldDistance = Math.hypot(current.x - current.holdX, current.y - current.holdY);
        const hasMovedToSort = isTouch
          ? current.isArmed && heldDistance >= TAB_DRAG_THRESHOLD
          : distance >= TAB_DRAG_THRESHOLD;
        if (
          event.type === "pointermove" &&
          isTouch &&
          !current.isArmed &&
          distance > TAB_TOUCH_SLOP
        ) {
          finish(false);
        } else if (event.type === "pointermove" && hasMovedToSort) {
          startDrag(current);
        }
      }
      if (event.type === "pointerup" || event.type === "pointercancel") {
        touches.delete(event.pointerId);
        if (gesture?.pointerId === event.pointerId) {
          finish(event.type === "pointerup");
        }
      }
      if (
        event.type === "lostpointercapture" &&
        gesture?.pointerId === event.pointerId &&
        (!gesture.captureElement || event.target === gesture.captureElement)
      ) {
        finish(false);
      }
    }

    // Capture can target the scroller after a drag; only that gesture's pointer click is suppressed.
    function onClick(event: MouseEvent) {
      const path =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>("[data-page-tab]")?.dataset.pageTab
          : undefined;
      if (
        event.detail !== 0 &&
        suppressedClick &&
        performance.now() < suppressedClick.until &&
        (path === suppressedClick.path || path === undefined)
      ) {
        suppressedClick = undefined;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    // Explicit keyboard and mouse menus remain available after a touch gesture has ended.
    function isTouchMenu(event: MouseEvent, path: string) {
      return (
        ("pointerType" in event && event.pointerType === "touch") ||
        Boolean(
          touchOrigin?.path === path &&
          touchOrigin.isReserved &&
          performance.now() < touchOrigin.until,
        )
      );
    }
    // Leaving the window or tab abandons the gesture, since its release can never arrive.
    function onBlur() {
      touches.clear();
      finish(false);
      clearOverlay();
    }
    function onVisibility() {
      if (document.hidden) {
        onBlur();
      }
    }
    // Escape abandons the gesture; swaps already shown stay, as after any other cancellation.
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && gesture) {
        event.preventDefault();
        finish(false);
      }
    }
    const pointerEvents = [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const;
    const touchEvents = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    for (const name of pointerEvents) {
      window.addEventListener(name, onPointer, { capture: true, passive: true });
    }
    for (const name of touchEvents) {
      scroller.addEventListener(name, onTouch, { passive: false });
    }
    scroller.addEventListener("click", onClick, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisibility);
    handlers.current = {
      begin,
      isTouchMenu,
      paint,
      end: () => finish(false),
      clearTouchOrigin: () => {
        touchOrigin = undefined;
      },
    };
    return () => {
      finish(false);
      for (const name of pointerEvents) {
        window.removeEventListener(name, onPointer, true);
      }
      for (const name of touchEvents) {
        scroller.removeEventListener(name, onTouch);
      }
      scroller.removeEventListener("click", onClick, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVisibility);
      handlers.current = undefined;
    };
  }, [scrollerRef, store]);

  // Handlers keep one identity for the bar's lifetime; only overlay and armed state change.
  const actions = useMemo(
    () => ({
      begin: (event: ReactPointerEvent<HTMLElement>, tab: PageTabView, onHoldRelease: () => void) =>
        handlers.current?.begin(event, tab, onHoldRelease),
      isTouchMenu: (event: MouseEvent, path: string) =>
        handlers.current?.isTouchMenu(event, path) ?? false,
      end: () => handlers.current?.end(),
      clearTouchOrigin: () => handlers.current?.clearTouchOrigin(),
      setOverlayElement: (element: HTMLDivElement | null) => {
        overlayRef.current = element;
        handlers.current?.paint();
      },
      finishDrop: (token: number) => {
        if (overlayState.current?.token === token) {
          overlayState.current = undefined;
          setOverlay(undefined);
        }
      },
    }),
    [],
  );
  return { overlay, armedPath, actions };
}
