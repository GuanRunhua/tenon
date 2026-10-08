import { useEffect, useRef } from "react";
import type { RefObject } from "react";

import { MAIN_CONTENT_ID } from "#/lib/constants/navigation.constants.ts";

const POPUP_SELECTOR = '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"]';

// Isolate the mounted composite, leaving body portals to their existing popup focus managers.
export function useTableFullscreen(
  enabled: boolean,
  boundaryRef: RefObject<HTMLElement | null>,
  toggleRef: RefObject<HTMLButtonElement | null>,
  onExit: () => void,
) {
  const scrollRef = useRef<{
    boundary: HTMLElement;
    main: HTMLElement;
    scrollTop: number;
  } | null>(null);
  // Capture inside the real gesture before fixed positioning removes the list from normal flow.
  function captureScroll() {
    const boundary = boundaryRef.current;
    const main = document.getElementById(MAIN_CONTENT_ID);
    if (!enabled && boundary && main) {
      scrollRef.current = { boundary, main, scrollTop: main.scrollTop };
    }
  }
  useEffect(() => {
    const boundary = boundaryRef.current;
    const toggle = toggleRef.current;
    if (!enabled || !boundary) {
      return;
    }
    const inert = new Map<HTMLElement, string | null>();
    let ancestor: HTMLElement | null = boundary;
    while (ancestor?.parentElement && ancestor.parentElement !== document.body) {
      for (const sibling of ancestor.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== ancestor) {
          inert.set(sibling, sibling.getAttribute("inert"));
          if (!sibling.hasAttribute("inert")) {
            sibling.setAttribute("inert", "");
          }
        }
      }
      ancestor = ancestor.parentElement;
    }
    const main = document.getElementById(MAIN_CONTENT_ID);
    // A shorthand write replaces longhands in browsers; retain each value and its own priority.
    const overflow = ["overflow", "overflow-x", "overflow-y"].map((property) => ({
      property,
      value: main?.style.getPropertyValue(property) ?? "",
      priority: main?.style.getPropertyPriority(property) ?? "",
    }));
    main?.style.setProperty("overflow", "hidden");
    toggle?.focus({ preventScroll: true });
    // Popup Escape handlers run first; Tab wraps only the card's own visible controls.
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        (event.key !== "Escape" && event.key !== "Tab")
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof HTMLElement) || !boundary?.contains(target)) {
        return;
      }
      if (
        target.closest(POPUP_SELECTOR) ||
        Array.from(document.querySelectorAll(POPUP_SELECTOR)).some((popup) =>
          popup.hasAttribute("data-open"),
        )
      ) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onExit();
      } else if (event.key === "Tab") {
        const controls = Array.from(
          boundary.querySelectorAll<HTMLElement>(
            "a[href], button, input, select, textarea, [tabindex]",
          ),
        ).filter((element) => {
          if (
            element.tabIndex < 0 ||
            element.matches(':disabled, [type="hidden"]') ||
            element.closest('[inert], [hidden], [aria-hidden="true"]')
          ) {
            return false;
          }
          let current: HTMLElement | null = element;
          while (current && boundary?.contains(current)) {
            const style = getComputedStyle(current);
            if (style.display === "none" || style.visibility === "hidden") {
              return false;
            }
            current = current.parentElement;
          }
          return true;
        });
        const first = controls[0];
        const last = controls.at(-1);
        // Programmatically focused sections can precede every tabbable control without being one.
        const isBeforeFirst =
          first &&
          (target === first ||
            Boolean(target.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING));
        const isAfterLast =
          last &&
          (target === last ||
            Boolean(target.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_PRECEDING));
        if (event.shiftKey && isBeforeFirst && last) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && isAfterLast && first) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      for (const [element, value] of inert) {
        if (value === null) {
          element.removeAttribute("inert");
        } else {
          element.setAttribute("inert", value);
        }
      }
      for (const { property } of overflow) {
        main?.style.removeProperty(property);
      }
      for (const { property, value, priority } of overflow) {
        if (value) {
          main?.style.setProperty(property, value, priority);
        }
      }
      const scroll = scrollRef.current;
      if (scroll?.boundary === boundary) {
        scrollRef.current = null;
        // A new route owns main's scroll after unmount; only the retained composite restores it.
        if (boundary.isConnected && scroll.main.isConnected) {
          scroll.main.scrollTop = scroll.scrollTop;
        }
      }
      if (toggle?.isConnected) {
        toggle.focus({ preventScroll: true });
      }
    };
  }, [enabled, boundaryRef, toggleRef, onExit]);
  return captureScroll;
}
