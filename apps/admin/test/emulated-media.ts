import { beforeAll } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

// Setup for both browser projects. Emulated media belongs to the page, which the files of one
// worker use in turn, so a file that changes it without restoring would change every later file:
// an animation it turns back on breaks timing and visibility checks there. Each file starts from
// the project's values instead (Playwright's `reducedMotion: "reduce"` and its defaults).
beforeAll(async () => {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
      { name: "forced-colors", value: "none" },
      { name: "prefers-contrast", value: "no-preference" },
    ],
  });
});
