import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { formatRelativeTime } from "./relative-time.util.ts";

// Sydney's midnight is 11 hours from UTC's here (its DST began on 4 October 2026), so calendar-day
// cases show that the browser zone, not UTC, decides the wording.
beforeEach(() => vi.stubEnv("TZ", "Australia/Sydney"));
afterEach(() => vi.unstubAllEnvs());

const NOW = new Date("2026-10-16T00:30:00+11:00");
function at(local: string) {
  return new Date(`${local}+11:00`);
}
const JUST_NOW = { en: "just now", "zh-CN": "刚刚" } as const;
function format(value: Date, language: "en" | "zh-CN", cutoffDays?: number) {
  return formatRelativeTime(value, NOW, { language, justNow: JUST_NOW[language], cutoffDays });
}

it("runs in the stubbed browser zone", () => {
  expect(NOW.getHours()).toBe(0);
  expect(NOW.getDate()).toBe(16);
});

it.each([
  ["20 seconds ago", at("2026-10-16T00:29:40"), "just now", "刚刚"],
  ["59.9 seconds ahead", new Date(NOW.getTime() + 59_900), "just now", "刚刚"],
  ["exactly one minute ago", at("2026-10-16T00:29:00"), "1 minute ago", "1分钟前"],
  ["45 minutes ago, across midnight", at("2026-10-15T23:45:00"), "45 minutes ago", "45分钟前"],
  ["2.5 hours ago, floored", at("2026-10-15T22:00:00"), "2 hours ago", "2小时前"],
  ["23.5 hours ago, floored", at("2026-10-15T01:00:00"), "23 hours ago", "23小时前"],
  ["24.5 hours ago, one calendar day", at("2026-10-15T00:00:00"), "yesterday", "昨天"],
  ["25.5 hours ago, two calendar days", at("2026-10-14T23:00:00"), "2 days ago", "前天"],
  ["3 calendar days ago", at("2026-10-13T00:30:00"), "3 days ago", "3天前"],
  ["6 calendar days ago", at("2026-10-10T00:00:00"), "6 days ago", "6天前"],
  ["5 minutes ahead", at("2026-10-16T00:35:00"), "in 5 minutes", "5分钟后"],
  ["2.5 hours ahead, floored", at("2026-10-16T03:00:00"), "in 2 hours", "2小时后"],
  ["35.5 hours ahead, one calendar day", at("2026-10-17T12:00:00"), "tomorrow", "明天"],
])("words %s in en and zh-CN", (_case, value, en, zh) => {
  expect(format(value, "en")).toStrictEqual({ text: en });
  expect(format(value, "zh-CN")).toStrictEqual({ text: zh });
});

it("counts calendar days in the browser zone rather than UTC", () => {
  const value = at("2026-10-14T23:00:00");
  expect(format(value, "en")).toStrictEqual({ text: "2 days ago" });
  vi.stubEnv("TZ", "UTC");
  expect(format(value, "en")).toStrictEqual({ text: "yesterday" });
});

it("leaves the date to the caller from the cutoff in either direction", () => {
  expect(format(at("2026-10-09T00:30:00"), "en")).toStrictEqual({ date: true });
  expect(format(at("2026-10-09T23:59:00"), "zh-CN")).toStrictEqual({ date: true });
  expect(format(at("2026-10-23T00:00:00"), "en")).toStrictEqual({ date: true });
  expect(format(at("2026-10-22T23:59:00"), "en")).toStrictEqual({ text: "in 6 days" });
  expect(format(at("2026-10-13T00:30:00"), "en", 3)).toStrictEqual({ date: true });
  expect(format(at("2026-10-14T23:00:00"), "zh-CN", 3)).toStrictEqual({ text: "前天" });
  expect(format(at("2026-10-09T00:30:00"), "en", 30)).toStrictEqual({ text: "7 days ago" });
});
