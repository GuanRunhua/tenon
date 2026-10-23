import { TZDate } from "@date-fns/tz";
import { expect, it } from "vite-plus/test";

import { resolveDateLocale } from "../hooks/use-tenon-date-config.ts";
import {
  createDateEdit,
  getDateKey,
  getDateValueIssue,
  resolveDateBounds,
} from "./date-value.util.ts";

it.each([
  "UTC",
  "Pacific/Kiritimati",
  "America/Adak",
  "Australia/Sydney",
  "America/New_York",
  "Pacific/Apia",
])("writes modern native Dates in %s", (zone) => {
  const date = createDateEdit("2026-10-16", zone);
  expect(date?.constructor).toBe(Date);
  expect(getDateKey(date, "date", zone)).toBe("2026-10-16");
});
it("writes the actual day start including midnight DST transitions", () => {
  expect(createDateEdit("2026-01-01", "Australia/Sydney")?.toISOString()).toBe(
    "2025-12-31T13:00:00.000Z",
  );
  const date = createDateEdit("2018-11-04", "America/Sao_Paulo");
  expect(date).toBeInstanceOf(Date);
  if (!date) {
    throw new Error("Expected a supported DST day");
  }
  expect(new TZDate(+date, "America/Sao_Paulo").getHours()).toBe(1);
});
it.each([
  ["0099-01-01", "Asia/Singapore"],
  ["1900-01-01", "Asia/Singapore"],
  ["0099-01-01", "Asia/Shanghai"],
  ["0099-01-01", "America/New_York"],
  ["2011-12-30", "Pacific/Apia"],
])("safely rejects unsafe conversion %s in %s", (key, zone) => {
  expect(createDateEdit(key, zone)).toBeUndefined();
  expect(getDateKey(key, "string", zone)).toBe(key);
});
it("keeps existing Date timestamps immutable, even at historical offsets", () => {
  const original = new Date("0098-12-31T17:04:35.000Z");
  const before = +original;
  expect(getDateKey(original, "date", "Asia/Singapore")).toBe("0099-01-01");
  expect(+original).toBe(before);
});
it.each(["0001-01-01", "0099-01-01", "9999-12-31"])(
  "retains safe UTC Date writes across the domain: %s",
  (key) => {
    expect(getDateKey(createDateEdit(key, "UTC"), "date", "UTC")).toBe(key);
  },
);
it("validates inclusive bounds without relaxing malformed config", () => {
  const same = resolveDateBounds("2026-01-01", "2026-01-01", "UTC");
  expect(getDateValueIssue("2026-01-01", false, "string", "UTC", same)).toBeUndefined();
  expect(getDateValueIssue("2026-01-02", false, "string", "UTC", same)).toBe("bounds");
  expect(resolveDateBounds("2026-01-02", "2026-01-01", "UTC").issue).toBe("interval");
  expect(resolveDateBounds(new Date(NaN), null, "UTC").issue).toBe("configuration");
  expect(resolveDateBounds("2026-1-1", null, "UTC").issue).toBe("configuration");
  expect(
    resolveDateBounds(new Date("2026-01-01T23:00:00Z"), null, "Pacific/Kiritimati").minimum,
  ).toBe("2026-01-02");
});
it("validates closed range completeness and calendar order", () => {
  expect(getDateValueIssue({ from: "2026-01-01", to: null }, true, "string", "UTC", {})).toBe(
    "incomplete",
  );
  expect(
    getDateValueIssue({ from: "2026-01-02", to: "2026-01-01" }, true, "string", "UTC", {}),
  ).toBe("order");
  expect(getDateValueIssue({ from: null, to: null }, true, "date", "UTC", {})).toBeUndefined();
  expect(getDateValueIssue({ from: undefined, to: null }, true, "date", "UTC", {})).toBe("invalid");
  expect(getDateValueIssue(new Date(NaN), false, "date", "UTC", {})).toBe("invalid");
});
it("uses UI locale and supported browser English preference independently of zones", () => {
  expect(resolveDateLocale("zh-CN", ["en-AU"]).code).toBe("zh-CN");
  expect(resolveDateLocale("en", ["fr-FR", "en-AU", "en-US"]).code).toBe("en-AU");
  expect(resolveDateLocale("en", ["en-GB"]).code).toBe("en-GB");
  expect(resolveDateLocale("en", ["en-NZ"]).code).toBe("en-US");
});

it("opts into open completeness without weakening canonical, order or bounds checks", () => {
  const cases = [
    [{ from: "2026-01-01", to: null }, undefined],
    [{ from: null, to: "2026-01-31" }, undefined],
    [{ from: "2026-1-1", to: null }, "invalid"],
    [{ from: "2026-01-", to: null }, "invalid"],
    [{ from: "2026-02-01", to: null }, "bounds"],
    [{ from: null, to: "2025-12-31" }, "bounds"],
    [{ from: "2026-01-20", to: "2026-01-10" }, "order"],
  ] as const;
  expect(cases).toHaveLength(7);
  const bounds = resolveDateBounds("2026-01-01", "2026-01-31", "UTC");
  for (const [value, issue] of cases) {
    expect(getDateValueIssue(value, true, "string", "UTC", bounds, true)).toBe(issue);
  }
});
