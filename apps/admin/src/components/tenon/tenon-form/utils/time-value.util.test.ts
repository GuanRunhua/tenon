import { expect, it } from "vite-plus/test";

import { getTimeValueIssue, parseTime, resolveTimeBounds } from "./time-value.util.ts";

it("accepts complete clocks at their declared precision, including midnight", () => {
  expect(parseTime("00:00", "minute")).toBe("00:00");
  expect(parseTime("23:59:59", "second")).toBe("23:59:59");
  expect(parseTime("24:00", "minute")).toBeUndefined();
  expect(parseTime("09:5", "minute")).toBeUndefined();
  expect(getTimeValueIssue("09:30:12", "minute", {})).toBe("precision");
  expect(getTimeValueIssue(undefined, "minute", {})).toBeUndefined();
  expect(getTimeValueIssue(null, "minute", {})).toBeUndefined();
});

it("validates ordered inclusive clock limits without changing values", () => {
  const bounds = resolveTimeBounds("09:30", "17:00", "minute");
  expect(getTimeValueIssue("09:30", "minute", bounds)).toBeUndefined();
  expect(getTimeValueIssue("17:00", "minute", bounds)).toBeUndefined();
  expect(getTimeValueIssue("09:00", "minute", bounds)).toBe("bounds");
  expect(resolveTimeBounds("22:00", "06:00", "minute").issue).toBe("interval");
  expect(resolveTimeBounds("9:00", null, "minute").issue).toBe("configuration");
});
