import { expect } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

// The project's media: Playwright's `reducedMotion: "reduce"` and its defaults. Setting features
// replaces every earlier override, so each call names all of them.
export async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value },
      { name: "prefers-color-scheme", value: "light" },
      { name: "forced-colors", value: "none" },
      { name: "prefers-contrast", value: "no-preference" },
    ],
  });
  await expect
    .poll(() => matchMedia("(prefers-reduced-motion: reduce)").matches)
    .toBe(value === "reduce");
}
