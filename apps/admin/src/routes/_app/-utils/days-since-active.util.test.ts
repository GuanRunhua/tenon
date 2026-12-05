import { afterEach, expect, it, vi } from "vite-plus/test";

import { getDaysSinceActive } from "./days-since-active.util.ts";

afterEach(() => vi.useRealTimers());
it("groups activity by the viewer's calendar day across midnight and DST", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 14, 0, 10));
  expect(getDaysSinceActive(new Date(2026, 9, 13, 23, 55))).toBe(1);
  expect(getDaysSinceActive(new Date(2026, 9, 14, 0, 1))).toBe(0);
  expect(getDaysSinceActive(new Date(2026, 9, 11, 12))).toBe(3);
  expect(getDaysSinceActive(new Date(2026, 9, 15))).toBe(0);
});
