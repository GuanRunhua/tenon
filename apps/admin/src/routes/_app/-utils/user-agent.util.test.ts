import { afterEach, expect, it, vi } from "vite-plus/test";

import { describeUserAgent, getActivityDay } from "./user-agent.util.ts";

it.each([
  [null, undefined],
  ["", undefined],
  [
    "Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/130.0 Safari/537.36 Edg/130.0",
    "Edge · Windows",
  ],
  [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit Chrome/130 Safari/537.36 OPR/115",
    "Opera · macOS",
  ],
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18) AppleWebKit Version/18 Mobile/15 Safari/604",
    "Safari · iOS",
  ],
  ["Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36", "Chrome · Android"],
  ["Mozilla/5.0 (X11; Linux x86_64) Gecko Firefox/130", "Firefox · Linux"],
  [
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Chrome · ChromeOS",
  ],
  ["unrecognized string", undefined],
])("describes only recognized browser and platform: %s", (ua, expected) => {
  expect(describeUserAgent(ua)).toBe(expected);
});
afterEach(() => vi.useRealTimers());
it("groups activity by the viewer's calendar day across midnight and DST", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 14, 0, 10));
  expect(getActivityDay(new Date(2026, 9, 13, 23, 55))).toBe(1);
  expect(getActivityDay(new Date(2026, 9, 14, 0, 1))).toBe(0);
  expect(getActivityDay(new Date(2026, 9, 11, 12))).toBe(3);
  expect(getActivityDay(new Date(2026, 9, 15))).toBe(0);
});
