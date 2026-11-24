import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { MARK_PIECE_OFFSETS } from "../constants/brand-motion.constants.ts";

// Play at the first visible desktop opportunity; cancellation always reveals the static identity.
export function useBrandIntro() {
  const identity = useRef<HTMLDivElement>(null);
  const hasPlayed = useRef(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    const element = identity.current;
    if (pathname !== "/sign-in" || !element) {
      return;
    }
    const desktop = window.matchMedia("(min-width: 701px)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animations: Animation[] = [];
    const scheduled = { frame: 0 };
    function play() {
      if (hasPlayed.current || !element) {
        return;
      }
      const paths = element.querySelectorAll<SVGPathElement>(".guest-hero-mark > path");
      const wordmark = element.querySelector<SVGSVGElement>(".guest-hero-wordmark");
      if (
        !wordmark ||
        typeof wordmark.animate !== "function" ||
        [...paths].some((path) => typeof path.animate !== "function")
      ) {
        return;
      }
      hasPlayed.current = true;
      paths.forEach((path, index) => {
        const offset = MARK_PIECE_OFFSETS[index];
        if (offset) {
          animations.push(
            path.animate(
              [
                { transform: `translate(${offset[0]}px, ${offset[1]}px)` },
                { transform: "translate(0px, 0px)" },
              ],
              { duration: 1200, easing: "cubic-bezier(0.45, 0, 0.55, 1)", fill: "both" },
            ),
          );
        }
      });
      const lettering = wordmark.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay: 800,
        duration: 400,
        fill: "both",
      });
      animations.push(lettering);
      lettering.onfinish = () => animations.splice(0).forEach((animation) => animation.cancel());
    }
    function update() {
      window.cancelAnimationFrame(scheduled.frame);
      if (!desktop.matches || reducedMotion.matches || document.visibilityState !== "visible") {
        animations.splice(0).forEach((animation) => animation.cancel());
        return;
      }
      // The first paint also lets React's development effect probe retire before playback starts.
      scheduled.frame = window.requestAnimationFrame(play);
    }
    update();
    desktop.addEventListener("change", update);
    reducedMotion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.cancelAnimationFrame(scheduled.frame);
      animations.forEach((animation) => animation.cancel());
      desktop.removeEventListener("change", update);
      reducedMotion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [pathname]);
  return identity;
}
