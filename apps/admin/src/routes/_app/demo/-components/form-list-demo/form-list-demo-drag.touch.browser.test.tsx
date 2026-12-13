import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { cdp, page } from "vite-plus/test/browser";

import {
  handlePoint,
  modelIds,
  pressOnHandle,
  renderFormListDemo,
  touch,
} from "#test/demo-form-list.tsx";

beforeEach(async () => {
  await page.viewport(900, 1000);
});
afterEach(async () => {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
});

it("Q18: pointercancel and window blur cancel, and a new session ignores another pointer", async () => {
  await renderFormListDemo();
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const { x, y: top } = handlePoint(1);
  const { y: bottom } = handlePoint(3);
  await pressOnHandle(1, () => touch({ type: "touchStart", touchPoints: [{ id: 1, x, y: top }] }));
  await touch({ type: "touchMove", touchPoints: [{ id: 1, x, y: bottom + 10 }] });
  await expect.poll(() => document.querySelector("[data-drag-slot]")).not.toBeNull();
  await touch({ type: "touchCancel", touchPoints: [] });
  await expect.poll(() => document.querySelector("[data-drag-slot]")).toBeNull();
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  await pressOnHandle(3, () =>
    touch({ type: "touchStart", touchPoints: [{ id: 2, x, y: bottom }] }),
  );
  await touch({ type: "touchMove", touchPoints: [{ id: 2, x, y: top - 10 }] });
  // A second finger lands and lifts while the first one drags.
  await touch({
    type: "touchStart",
    touchPoints: [
      { id: 2, x, y: top - 10 },
      { id: 3, x: x + 100, y: bottom },
    ],
  });
  await touch({ type: "touchEnd", touchPoints: [{ id: 3, x: x + 100, y: bottom }] });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  // Headless Chromium cannot change OS window focus; this is its native environment event.
  window.dispatchEvent(new Event("blur"));
  await touch({ type: "touchEnd", touchPoints: [] });
  expect(modelIds()).toStrictEqual([101, 102, 103]);
  // A drop by either earlier pointer would have moved line 3 first, so this order proves neither did.
  await pressOnHandle(3, () =>
    touch({ type: "touchStart", touchPoints: [{ id: 4, x, y: bottom }] }),
  );
  await touch({ type: "touchMove", touchPoints: [{ id: 4, x, y: top - 10 }] });
  await touch({ type: "touchEnd", touchPoints: [] });
  await expect.poll(modelIds).toStrictEqual([103, 101, 102]);
});
