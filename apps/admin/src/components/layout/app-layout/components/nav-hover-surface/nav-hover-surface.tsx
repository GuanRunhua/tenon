import { animate } from "motion/mini";
import { spring } from "motion/react";
import { useEffect, useRef } from "react";

import { useSidebar } from "#/components/ui/sidebar.tsx";
import { REDUCED_MOTION_QUERY } from "#/lib/constants/appearance.constants.ts";

const ROW_SELECTOR = [
  '[data-sidebar="menu-button"]:not(:disabled, [aria-disabled="true"])',
  '[data-sidebar="menu-sub-button"]:not(:disabled, [aria-disabled="true"])',
].join(", ");

// One hover fill that glides between a menu's rows for a mouse pointer (D-734). It is the last child
// of a positioned, isolated nav and stacks beneath everything else there, the current-item marker
// and the names included. It fades in where the pointer enters and out where it leaves, and out when
// the sidebar collapses or expands, since the rows move under it then.
export function NavHoverSurface() {
  const surfaceRef = useRef<HTMLSpanElement>(null);
  const { state } = useSidebar();
  useEffect(() => {
    const surface = surfaceRef.current;
    const menu = surface?.parentElement;
    if (!surface || !menu) {
      return;
    }
    let row: Element | null = null;
    let glide: ReturnType<typeof animate> | undefined;
    // Where the surface is now, mid-glide included.
    const current = () => ({
      transform: getComputedStyle(surface).transform,
      width: `${surface.getBoundingClientRect().width}px`,
      height: `${surface.getBoundingClientRect().height}px`,
    });
    // Stops a glide where it is, so a fade-out or the next glide starts from there.
    const stop = () => {
      if (glide) {
        const here = current();
        glide.cancel();
        glide = undefined;
        Object.assign(surface.style, here);
      }
    };
    const hide = () => {
      stop();
      row = null;
      surface.removeAttribute("data-shown");
    };
    const onPointerOver = (event: PointerEvent) => {
      const next = event.target instanceof Element ? event.target.closest(ROW_SELECTOR) : null;
      if (event.pointerType !== "mouse" || !next || next === row || !menu.contains(next)) {
        return;
      }
      const box = menu.getBoundingClientRect();
      const rect = next.getBoundingClientRect();
      const to = {
        transform: `translate(${rect.left - box.left + menu.scrollLeft}px, ${rect.top - box.top + menu.scrollTop}px)`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      };
      const from = row && !matchMedia(REDUCED_MOTION_QUERY).matches ? current() : null;
      stop();
      Object.assign(surface.style, to);
      if (from) {
        glide = animate(
          surface,
          {
            transform: [from.transform, to.transform],
            width: [from.width, to.width],
            height: [from.height, to.height],
          },
          { type: spring, stiffness: 500, damping: 40 },
        );
      }
      row = next;
      surface.setAttribute("data-shown", "");
    };
    menu.addEventListener("pointerover", onPointerOver);
    menu.addEventListener("pointerleave", hide);
    return () => {
      menu.removeEventListener("pointerover", onPointerOver);
      menu.removeEventListener("pointerleave", hide);
      hide();
    };
    // A collapse or expand restarts the effect, whose cleanup hides the surface.
  }, [state]);
  return (
    <span
      ref={surfaceRef}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 -z-1 rounded-lg bg-tn-sidebar-hover opacity-0 transition-opacity duration-200 ease-out data-shown:opacity-100 motion-reduce:transition-none forced-colors:hidden"
    />
  );
}
