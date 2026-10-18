import { expect, it } from "vite-plus/test";

import {
  createDateTimeEdit,
  getDateTimeKey,
  getDateTimeValueIssue,
  parseLocalDateTime,
  resolveDateTimeBounds,
} from "./date-time-value.util.ts";

it("uses the installed first fold occurrence and rejects a gap through full-field roundtrip", () => {
  expect(createDateTimeEdit("2027-04-04T02:30", "Australia/Sydney", "minute")?.toISOString()).toBe(
    "2027-04-03T15:30:00.000Z",
  );
  expect(createDateTimeEdit("2026-10-04T02:30", "Australia/Sydney", "minute")).toBeUndefined();
  expect(parseLocalDateTime("2026-10-04T02:30", "minute")).toBe("2026-10-04T02:30");
});
it("keeps original Dates precise and writes only at the active precision", () => {
  const original = new Date("2026-02-01T03:30:12.345Z");
  expect(getDateTimeKey(original, "date", "Australia/Sydney", "minute")).toBe("2026-02-01T14:30");
  expect(
    getDateTimeValueIssue(original, false, "date", "Australia/Sydney", "minute", {}),
  ).toBeUndefined();
  expect(original.toISOString()).toBe("2026-02-01T03:30:12.345Z");
  expect(createDateTimeEdit("2026-02-01T14:31", "Australia/Sydney", "minute")?.toISOString()).toBe(
    "2026-02-01T03:31:00.000Z",
  );
  expect(
    createDateTimeEdit("2026-02-01T14:31:12", "Australia/Sydney", "second")?.toISOString(),
  ).toBe("2026-02-01T03:31:12.000Z");
});
it("validates local grammar, Gregorian domain and static string precision without a zone", () => {
  expect(parseLocalDateTime("0001-01-01T00:00", "minute")).toBe("0001-01-01T00:00");
  expect(parseLocalDateTime("9999-12-31T23:59:59", "second")).toBe("9999-12-31T23:59:59");
  expect(parseLocalDateTime("2026-02-30T12:00", "minute")).toBeUndefined();
  expect(parseLocalDateTime("2026-02-01T24:00", "minute")).toBeUndefined();
  expect(
    getDateTimeValueIssue(
      "2026-02-01T12:00:12",
      false,
      "string",
      "Definitely/Invalid",
      "minute",
      {},
    ),
  ).toBe("precision");
});
it("compares full inclusive bounds and keeps range positions", () => {
  const bounds = resolveDateTimeBounds(
    "2026-02-01T09:30",
    "2026-02-01T17:00",
    "string",
    "unused",
    "minute",
  );
  expect(
    getDateTimeValueIssue("2026-02-01T09:30", false, "string", "unused", "minute", bounds),
  ).toBeUndefined();
  expect(
    getDateTimeValueIssue("2026-02-01T09:00", false, "string", "unused", "minute", bounds),
  ).toBe("bounds");
  expect(
    getDateTimeValueIssue(
      { from: "2026-02-01T12:00", to: "2026-02-01T11:00" },
      true,
      "string",
      "unused",
      "minute",
      {},
    ),
  ).toBe("order");
  expect(
    resolveDateTimeBounds("2026-02-01T12:00", "2026-02-01T11:00", "string", "unused", "minute")
      .issue,
  ).toBe("interval");
  expect(
    getDateTimeValueIssue({ from: null, to: null }, true, "date", "UTC", "minute", {}),
  ).toBeUndefined();
});
