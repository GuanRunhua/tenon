import { flushSync } from "react-dom";

import {
  THEME_TRANSITION_DURATION,
  THEME_FADE_DURATION,
  REDUCED_MOTION_QUERY,
} from "#/lib/constants/appearance.constants.ts";

type ThemeTransitionOptions = {
  kind: "expand" | "shrink" | "fade" | "immediate";
  origin?: { x: number; y: number };
};

let activeTransition: ViewTransition | undefined;
let activeOwner: object | undefined;

// Keep updates independent of snapshot success: skipping an animation must never skip a preference.
export async function runThemeTransition(
  { kind, origin }: ThemeTransitionOptions,
  update: () => void,
) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    update();
    return;
  }
  let isReduced = true;
  try {
    isReduced = window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    // Without a readable motion preference, keep the immediate accessible fallback.
  }
  if (kind === "immediate" || isReduced || typeof document.startViewTransition !== "function") {
    activeTransition?.skipTransition();
    flushSync(update);
    // Without page transitions, the day/night pill still completes its own CSS movement.
    if (!isReduced && (kind === "expand" || kind === "shrink")) {
      await new Promise<void>((resolve) => setTimeout(resolve, THEME_TRANSITION_DURATION));
    }
    return;
  }
  activeTransition?.skipTransition();
  const owner = {};
  activeOwner = owner;
  const root = document.documentElement;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const x = origin?.x ?? width / 2;
  const y = origin?.y ?? height / 2;
  const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 1;
  // Relative clip geometry follows the snapshot's own raster scale. Absolute lengths on
  // Chromium's high-DPI transition images can be interpreted as device pixels instead of CSS pixels.
  // CSS circle percentages use the normalized diagonal; the extra pixel covers corner antialiasing.
  const radiusBasis = Math.hypot(width, height) / Math.SQRT2;
  root.dataset.vt = kind;
  root.style.setProperty("--vt-x", `${(x / width) * 100}%`);
  root.style.setProperty("--vt-y", `${(y / height) * 100}%`);
  root.style.setProperty("--vt-r", `${(radius / radiusBasis) * 100}%`);
  root.style.setProperty(
    "--vt-dur",
    `${kind === "fade" ? THEME_FADE_DURATION : THEME_TRANSITION_DURATION}ms`,
  );
  let hasUpdated = false;
  // The guard also covers implementations that throw after invoking their callback.
  function updateOnce() {
    if (!hasUpdated) {
      hasUpdated = true;
      flushSync(update);
    }
  }
  try {
    let transition: ViewTransition;
    try {
      transition = document.startViewTransition(updateOnce);
    } catch (error) {
      if (hasUpdated) {
        throw error;
      }
      updateOnce();
      return;
    }
    activeTransition = transition;
    // Observe both promises immediately; a skipped snapshot rejects ready even when the update succeeded.
    const animation = Promise.allSettled([transition.ready, transition.finished]);
    try {
      await transition.updateCallbackDone;
      updateOnce();
    } finally {
      await animation;
    }
  } finally {
    if (activeOwner === owner) {
      activeOwner = undefined;
      activeTransition = undefined;
      delete root.dataset.vt;
      for (const name of ["--vt-x", "--vt-y", "--vt-r", "--vt-dur"]) {
        root.style.removeProperty(name);
      }
    }
  }
}
