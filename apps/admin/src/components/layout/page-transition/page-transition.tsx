import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import { useTenonConfig } from "#/components/tenon/tenon-config-provider/hooks/use-tenon-config.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";
import {
  getPageTransitionAnimations,
  pickPageTransitionEffect,
} from "#/lib/utils/page-transition.util.ts";
import type { PageTransitionEffect } from "#/lib/utils/page-transition.util.ts";

const TYPE = "tenon-page";
const NAME = "tenon-page";
const STYLE_PROPERTIES = [
  "--page-transition-radius",
  "--page-transition-background",
  "--page-transition-inset",
  "--page-old-inset",
  "--page-old-width",
  "--page-old-height",
  "--page-new-inset",
  "--page-new-width",
];
const CLIPPING_OVERFLOW = /^(auto|scroll|hidden|clip)$/;

// Stable visual ownership stays outside the existing pathname/refresh-keyed business outlet.
// Adapted from Animate UI's TanStack registry; page-transition.util.ts retains its source notice.
export function PageTransition({ children }: { children: ReactNode }) {
  const router = useRouter();
  const effect = useTenonConfig().layout.pageTransition;
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const elementRef = useRef<HTMLDivElement>(null);
  const pointRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const previousEffect = useRef<PageTransitionEffect>("fade");

  useEffect(() => {
    const onInput = (event: PointerEvent | KeyboardEvent) => {
      pointRef.current =
        event.type === "pointerdown" && "clientX" in event
          ? { x: event.clientX, y: event.clientY }
          : undefined;
    };
    document.addEventListener("pointerdown", onInput, true);
    document.addEventListener("keydown", onInput, true);
    return () => {
      document.removeEventListener("pointerdown", onInput, true);
      document.removeEventListener("keydown", onInput, true);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    // Older Router engines bypass the types predicate; disable the whole option on that path.
    const supported =
      typeof document.startViewTransition === "function" &&
      "activeViewTransition" in document &&
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("selector(:active-view-transition-type(a))");
    if (!supported || effect === "none" || reduced) {
      router.update({ context: router.options.context, defaultViewTransition: false });
      return;
    }
    type Run = { transition: ViewTransition; animations: Animation[] };
    let active: Run | undefined;
    let pendingSnapshot: ReturnType<typeof snapshotOf> | undefined;
    // Retired completions may release their handles, but never a newer transition's marker.
    function finish(run: Run) {
      run.animations.forEach((animation) => animation.cancel());
      if (active !== run) {
        return;
      }
      active = undefined;
      root.removeAttribute("data-page-transition");
      STYLE_PROPERTIES.forEach((name) => root.style.removeProperty(name));
    }
    // Skip only the page operation owned here; Router still commits its ordinary update.
    function stop() {
      if (active) {
        active.transition.skipTransition();
        finish(active);
      }
    }
    router.update({
      context: router.options.context,
      defaultViewTransition: {
        types: (change) => {
          const element = elementRef.current;
          if (
            !change.fromLocation ||
            !change.pathChanged ||
            root.hasAttribute("data-vt") ||
            !element
          ) {
            return false;
          }
          // This is before Router's DOM update, so the old image keeps its actual scroll offset.
          pendingSnapshot = snapshotOf(element, pointRef.current);
          return [TYPE];
        },
      },
    });
    const unsubscribe = router.subscribe("onBeforeRouteMount", (change) => {
      const transition = document.activeViewTransition;
      const element = elementRef.current;
      const leaving = pendingSnapshot;
      if (
        !change.fromLocation ||
        !change.pathChanged ||
        root.hasAttribute("data-vt") ||
        !transition?.types.has(TYPE) ||
        !element ||
        !leaving
      ) {
        return;
      }
      stop();
      pendingSnapshot = undefined;
      const run: Run = { transition, animations: [] };
      active = run;
      const selected =
        effect === "random" ? pickPageTransitionEffect(previousEffect.current) : effect;
      previousEffect.current = selected;
      root.dataset.pageTransition = selected;
      // Skipped snapshots reject ready separately from the committed Router update.
      void transition.finished.then(
        () => finish(run),
        () => finish(run),
      );
      void transition.ready
        .then(() => {
          if (active !== run) {
            return;
          }
          if (root.hasAttribute("data-vt") || !elementRef.current) {
            stop();
            return;
          }
          const arriving = snapshotOf(elementRef.current, leaving.point);
          const view = arriving.viewport;
          if (view.right <= view.left || view.bottom <= view.top) {
            stop();
            return;
          }
          const properties = {
            "--page-transition-inset": `${view.top}px ${window.innerWidth - view.right}px ${window.innerHeight - view.bottom}px ${view.left}px`,
            "--page-transition-radius": clipRadius(elementRef.current, view),
            "--page-transition-background": backgroundOf(elementRef.current),
            "--page-old-inset": `${leaving.rect.top - view.top}px auto auto ${leaving.rect.left - view.left}px`,
            "--page-old-width": `${leaving.rect.width}px`,
            "--page-old-height": `${leaving.rect.height}px`,
            "--page-new-inset": `${arriving.rect.top - view.top}px auto auto ${arriving.rect.left - view.left}px`,
            "--page-new-width": `${arriving.rect.width}px`,
          };
          Object.entries(properties).forEach(([name, value]) =>
            root.style.setProperty(name, value),
          );
          const animations = getPageTransitionAnimations(
            selected,
            transition.types.has("nav-back"),
            arriving.frame,
            leaving.frame,
          );
          run.animations.push(
            root.animate(animations.exit.keyframes, {
              ...animations.exit.options,
              pseudoElement: `::view-transition-old(${NAME})`,
            }),
          );
          run.animations.push(
            root.animate(animations.enter.keyframes, {
              ...animations.enter.options,
              pseudoElement: `::view-transition-new(${NAME})`,
            }),
          );
        })
        .catch(() => {
          transition.skipTransition();
          finish(run);
        });
    });
    return () => {
      unsubscribe();
      router.update({ context: router.options.context, defaultViewTransition: false });
      stop();
    };
  }, [router, effect, reduced]);

  return (
    <div
      ref={elementRef}
      data-slot="page-transition"
      data-page-transition={effect}
      className="app-page-outlet"
    >
      {children}
    </div>
  );
}

// Snapshot images keep their full border boxes; only their visible content slice may animate.
function snapshotOf(element: HTMLElement, point?: { x: number; y: number }) {
  const rect = element.getBoundingClientRect();
  const main = element.closest("main");
  const bounds = (main ?? element).getBoundingClientRect();
  let left = Math.max(0, bounds.left);
  let right = Math.min(window.innerWidth, bounds.right);
  let top = Math.max(0, bounds.top);
  let bottom = Math.min(window.innerHeight, bounds.bottom);
  let parent = element.parentElement;
  while (parent) {
    const style = getComputedStyle(parent);
    const box = parent.getBoundingClientRect();
    if (CLIPPING_OVERFLOW.test(style.overflowX)) {
      left = Math.max(left, box.left + parent.clientLeft);
      right = Math.min(right, box.left + parent.clientLeft + parent.clientWidth);
    }
    if (CLIPPING_OVERFLOW.test(style.overflowY)) {
      top = Math.max(top, box.top + parent.clientTop);
      bottom = Math.min(bottom, box.top + parent.clientTop + parent.clientHeight);
    }
    parent = parent.parentElement;
  }
  const frame = element.closest("[data-app-frame]");
  frame?.querySelectorAll("[data-app-header], [data-app-tabs]").forEach((chrome) => {
    const box = chrome.getBoundingClientRect();
    if (box.height > 0) {
      top = Math.max(top, box.bottom);
    }
  });
  const footer = frame?.querySelector("[data-app-footer]")?.getBoundingClientRect();
  if (footer && footer.bottom > top && footer.top < bottom) {
    bottom = Math.min(bottom, footer.top);
  }
  const viewport = { left, right: Math.max(left, right), top: Math.min(top, bottom), bottom };
  const from = Math.min(Math.max(0, viewport.top - rect.top), rect.height);
  const to = Math.max(from, Math.min(rect.height, viewport.bottom - rect.top));
  return {
    rect,
    viewport,
    point,
    frame: {
      width: rect.width,
      top: from,
      bottom: to,
      x: point ? point.x - rect.left : (viewport.left + viewport.right) / 2 - rect.left,
      y: point ? point.y - rect.top : (viewport.top + viewport.bottom) / 2 - rect.top,
    },
  };
}

// Transparent page wrappers inherit the nearest painted surface for isolated snapshots.
function backgroundOf(element: HTMLElement): string {
  const color = getComputedStyle(element).backgroundColor;
  if (color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) {
    return color;
  }
  return element.parentElement ? backgroundOf(element.parentElement) : "canvas";
}

// Preserve the nearest clipping surface's corners without creating another scroll owner.
function clipRadius(
  element: HTMLElement,
  rect: { top: number; right: number; bottom: number; left: number },
) {
  let parent: HTMLElement | null = element;
  while (parent) {
    const style = getComputedStyle(parent);
    if (
      style.borderRadius &&
      style.borderRadius !== "0px" &&
      (parent === element ||
        CLIPPING_OVERFLOW.test(style.overflowX) ||
        CLIPPING_OVERFLOW.test(style.overflowY))
    ) {
      break;
    }
    parent = parent.parentElement;
  }
  if (!parent) {
    return "0px";
  }
  const style = getComputedStyle(parent);
  const outer = parent.getBoundingClientRect();
  const top = parseFloat(style.borderTopWidth);
  const right = parseFloat(style.borderRightWidth);
  const bottom = parseFloat(style.borderBottomWidth);
  const left = parseFloat(style.borderLeftWidth);
  const touches = {
    top: rect.top - (outer.top + top) < 1,
    right: outer.right - right - rect.right < 1,
    bottom: outer.bottom - bottom - rect.bottom < 1,
    left: rect.left - (outer.left + left) < 1,
  };
  const corner = (radius: string, a: boolean, b: boolean, border: number) =>
    a && b ? `${Math.max(0, parseFloat(radius) - border)}px` : "0px";
  return [
    corner(style.borderTopLeftRadius, touches.top, touches.left, Math.max(top, left)),
    corner(style.borderTopRightRadius, touches.top, touches.right, Math.max(top, right)),
    corner(style.borderBottomRightRadius, touches.bottom, touches.right, Math.max(bottom, right)),
    corner(style.borderBottomLeftRadius, touches.bottom, touches.left, Math.max(bottom, left)),
  ].join(" ");
}
