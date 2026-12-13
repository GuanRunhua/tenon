import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  actions,
  completed,
  Harness,
  input,
  isBlocked,
  mount,
  mouse,
  resetHarness,
  stopTouch,
  touch,
} from "#test/slider-form.tsx";

// A fresh page loads the lazy Slider module and the web font on its first render, which moves the
// track under a touch already aimed at it; render once and let both finish first.
beforeAll(async () => {
  await mount(<Harness />);
  await vi.waitFor(input, { timeout: 5000 });
  await document.fonts.ready;
});
beforeEach(() => {
  resetHarness();
});
afterEach(async () => {
  await stopTouch();
});

it("normal touch release completes once while cancellation preserves applied values without completion", async () => {
  await mount(<Harness />);
  await touch("start", 60);
  await touch("move", 70);
  await touch("end", 70);
  expect(actions().read().amount).toBe(70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
  // Far enough from the thumb at 70 that the touch jumps rather than grabbing the thumb's enlarged
  // touch target. After a cancel the browser sends nothing more for that touch.
  await touch("start", 95);
  await touch("cancel", 95);
  expect(actions().read().amount).toBe(95);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
it("keeps held focus enabled, refuses native proposals and unlocks without a stale completion", async () => {
  await mount(<Harness />);
  await mouse("down", 60);
  const previous = input();
  previous.focus();
  actions().block(true);
  await expect.poll(isBlocked).toBe(true);
  await expect.poll(() => input()).toBe(previous);
  expect(input().disabled).toBe(false);
  expect(document.activeElement).toBe(previous);
  await mouse("move", 80);
  await userEvent.keyboard("{ArrowRight}");
  await touch("start", 80);
  await mouse("up", 80);
  await touch("end", 80);
  actions().block(false);
  await expect.poll(isBlocked).toBe(false);
  expect(actions().read().amount).toBe(60);
  expect(completed).not.toHaveBeenCalled();
  await mouse("down", 70);
  await mouse("up", 70);
  expect(completed.mock.calls).toStrictEqual([[70]]);
});
