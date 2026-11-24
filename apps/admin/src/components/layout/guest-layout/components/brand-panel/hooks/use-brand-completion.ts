import { type RefObject, useEffect } from "react";

import type { GuestCompletion } from "#/hooks/use-guest-completion.ts";

import { MARK_PIECE_OFFSETS } from "../constants/brand-motion.constants.ts";

// Per piece, in path order: the snap's start and, once it has locked, the start of its breathing.
const SNAP_DELAYS = [0, 30, 60, 0, 40];
const BREATHE_DELAYS = [700, 1060, 1180, 820, 940];
const SNAP_EASING = "cubic-bezier(0.34, 1.5, 0.64, 1)";

// While a completed write opens its next page, the mark's joint locks once and its pieces then
// dim in turn, so the mark is the wait indicator. A failure or the page leaving stops both.
export function useBrandCompletion(
  identity: RefObject<HTMLDivElement | null>,
  completion: GuestCompletion | undefined,
) {
  const isOpening = completion === "opening";
  useEffect(() => {
    const element = identity.current;
    if (!isOpening || !element || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const paths = element.querySelectorAll<SVGPathElement>(".guest-hero-mark > path");
    const animations = [...paths].flatMap((path, index) => {
      const offset = MARK_PIECE_OFFSETS[index];
      if (!offset) {
        return [];
      }
      const pulled = `translate(${offset[0]}px, ${offset[1]}px)`;
      return [
        path.animate(
          [
            { transform: "translate(0px, 0px)", easing: SNAP_EASING },
            { transform: pulled, offset: 0.35, easing: SNAP_EASING },
            { transform: "translate(0px, 0px)" },
          ],
          { duration: 560, delay: SNAP_DELAYS[index] },
        ),
        path.animate(
          [
            { opacity: 1, easing: "ease-in-out" },
            { opacity: 0.45, offset: 0.45, easing: "ease-in-out" },
            { opacity: 1 },
          ],
          { duration: 1400, delay: BREATHE_DELAYS[index], iterations: Infinity },
        ),
      ];
    });
    return () => animations.forEach((animation) => animation.cancel());
  }, [identity, isOpening]);
}
