import { useCallback, useSyncExternalStore } from "react";

// Whether a CSS media query matches, following changes such as a resize or rotation. Only
// client-rendered layouts use it; the prerendered shell reads `false`.
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
