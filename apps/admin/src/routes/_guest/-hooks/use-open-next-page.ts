import { type NavigateOptions, useRouter } from "@tanstack/react-router";
import { useRef } from "react";

// Long enough for the brand panel's snap and greeting to finish.
const COMPLETION_MOTION_MS = 1200;

// Opens a completed guest write's next page. The first call keeps the completed state on screen
// until its motion has played, while the next page preloads; a retry after a failed opening goes at
// once. Under reduced motion there is nothing to wait for besides the preload.
export function useOpenNextPage() {
  const router = useRouter();
  const startedAt = useRef<number | undefined>(undefined);
  return async (options: NavigateOptions) => {
    startedAt.current ??= Date.now();
    const motionLeft = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : startedAt.current + COMPLETION_MOTION_MS - Date.now();
    await Promise.all([
      router.preloadRoute(options),
      new Promise<void>((resolve) => setTimeout(resolve, motionLeft)),
    ]);
    await router.navigate(options);
  };
}
