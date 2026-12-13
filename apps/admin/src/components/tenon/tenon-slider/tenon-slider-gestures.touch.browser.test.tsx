import { afterEach, beforeAll, beforeEach, expect, it } from "vite-plus/test";

import { stopTouch, touch } from "#test/slider-form.tsx";
import { actions, committed, Consumer, mount, resetConsumer } from "#test/slider.tsx";

// A fresh page loads the web font on its first render, which widens the readout and moves the
// track under a touch already aimed at it; render once and let the font finish first.
beforeAll(async () => {
  await mount(<Consumer />);
  await document.fonts.ready;
});
beforeEach(() => {
  resetConsumer();
});
afterEach(async () => {
  await stopTouch();
});

// Chromium itself sends a touch's duplicate starts (pointerdown and touchstart) and its three
// releases (pointerup, lostpointercapture and touchend).
it("bridges duplicate touch starts and deduplicates pointerup, lost capture and touchend", async () => {
  await mount(<Consumer initial={[30, 70]} />);
  await touch("start", 40);
  await touch("end", 40);
  expect(actions().value()).toStrictEqual([40, 70]);
  expect(committed.mock.calls).toStrictEqual([[[40, 70]]]);
});

it("retires a cancelled touch without rollback or stale writes", async () => {
  await mount(<Consumer />);
  await touch("start", 60);
  expect(actions().value()).toBe(60);
  await touch("cancel", 60);
  expect(actions().value()).toBe(60);
  expect(committed).not.toHaveBeenCalled();
});
