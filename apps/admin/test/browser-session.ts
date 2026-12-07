import { beforeEach } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";

import { setReducedMotion } from "#test/emulated-media.ts";

// Setup for both browser projects. Emulated media and the real pointer belong to the page, which
// the files of one worker use in turn, so a test that changes them would change every later test.
// Each test starts from the project's media with the pointer off the page instead.
beforeEach(async () => {
  await setReducedMotion("reduce");
  await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: -1, y: -1 });
});
