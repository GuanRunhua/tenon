import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

// The start of the current minute; equal within a minute, so subscribers re-render only when it changes.
function getMinute() {
  return Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
}

// One timer serves every subscriber, aligned to the next minute; a hidden page stops it and the
// next visible, focus or pageshow event resynchronizes at once.
function refresh() {
  clearTimeout(timer);
  timer = undefined;
  if (document.visibilityState !== "visible") {
    return;
  }
  for (const listener of listeners) {
    listener();
  }
  timer = setTimeout(refresh, MINUTE_MS - (Date.now() % MINUTE_MS));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTimeout(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    }
  };
}

function ignore() {
  return () => {};
}

// The current minute (epoch milliseconds at its start) on one shared, minute-aligned clock that
// pauses while the page is hidden. An inactive caller reads the minute without subscribing.
export function useMinuteTime(isActive: boolean) {
  return useSyncExternalStore(isActive ? subscribe : ignore, getMinute, getMinute);
}
