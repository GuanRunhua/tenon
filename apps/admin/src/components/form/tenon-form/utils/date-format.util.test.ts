import { enAU, enGB, enUS, zhCN } from "date-fns/locale";
import { describe, expect, it } from "vite-plus/test";

import {
  compileDateFormat,
  completeDateSeparator,
  formatCalendarDate,
  parseCanonicalDate,
  parseDateText,
} from "./date-format.util.ts";

const NUMERIC_CASES = [
  [zhCN, "yyyy-MM-dd", "2026-2-1", "2026-02-01"],
  [enAU, "dd/MM/yyyy", "1/2/2026", "2026-02-01"],
  [enGB, "dd/MM/yyyy", "1/2/2026", "2026-02-01"],
  [enUS, "MM/dd/yyyy", "1/2/2026", "2026-01-02"],
] as const;
it("accepts unpadded numeric dates and supplies readable hints", () => {
  expect(NUMERIC_CASES).toHaveLength(4);
  for (const [locale, pattern, text, key] of NUMERIC_CASES) {
    const compiled = compileDateFormat(pattern, locale);
    expect(parseDateText(text, compiled)).toBe(key);
    expect(compiled.hint).toBe(pattern.toLowerCase());
  }
});
it.each(["0001-01-01", "0099-01-01", "2000-02-29", "9999-12-31", "2011-12-30"])(
  "retains the complete calendar identity %s",
  (key) => {
    expect(parseCanonicalDate(key)).toBeInstanceOf(Date);
    expect(formatCalendarDate(key, compileDateFormat("yyyy-MM-dd", enUS))).toBe(key);
  },
);
it.each([
  "0000-01-01",
  "10000-01-01",
  "2026-02-29",
  "2026-04-31",
  "2026-00-01",
  "2026-13-01",
  "2026-01-00",
  "2026-1-1",
  "26-01-01",
  "2026-01-01Z",
  "2026-01-01 ",
  "garbage",
  "",
  null,
  undefined,
  20260101,
])("rejects malformed canonical data %s", (key) => {
  expect(parseCanonicalDate(key)).toBeUndefined();
});
it.each([
  "1/2/2",
  "1/2/20",
  "1/2/202",
  "1/2/",
  "1/2",
  "",
  "31/2/2026",
  "29/2/1900",
  "1/2/20260",
  "1/2/-001",
])("blocks incomplete/impossible text %s", (text) => {
  expect(parseDateText(text, compileDateFormat("dd/MM/yyyy", enGB))).toBeUndefined();
});
it("supports complete localized month and ordinal names", () => {
  expect(parseDateText("February 1, 2026", compileDateFormat("MMMM d, yyyy", enUS))).toBe(
    "2026-02-01",
  );
  expect(parseDateText("1 Feb 0099", compileDateFormat("d MMM yyyy", enGB))).toBe("0099-02-01");
  expect(parseDateText("2026年2月1日", compileDateFormat("yyyy'年'M'月'd'日'", zhCN))).toBe(
    "2026-02-01",
  );
  expect(
    parseDateText("Sunday, February 1st, 2026", compileDateFormat("EEEE, MMMM do, yyyy", enUS)),
  ).toBe("2026-02-01");
  expect(parseDateText("Jan 1, 2026", compileDateFormat("MMMM d, yyyy", enUS))).toBeUndefined();
  expect(
    parseDateText("Monday, February 1st, 2026", compileDateFormat("EEEE, MMMM do, yyyy", enUS)),
  ).toBeUndefined();
});
describe("localized aliases keep their original full-year guarantees", () => {
  const supported = [
    [enUS, "P"],
    [enAU, "P"],
    [enAU, "PP"],
    [enAU, "PPP"],
    [enAU, "PPPP"],
    [enGB, "P"],
    [enGB, "PP"],
    [enGB, "PPP"],
    [enGB, "PPPP"],
    [zhCN, "PP"],
  ] as const;
  const unsupported = [
    [enUS, "PP"],
    [enUS, "PPP"],
    [enUS, "PPPP"],
    [zhCN, "P"],
    [zhCN, "PPP"],
    [zhCN, "PPPP"],
  ] as const;
  it("retains the tested alias inventory", () => {
    expect(supported).toHaveLength(10);
    expect(unsupported).toHaveLength(6);
  });
  it.each(supported)("round-trips full years for %s %s", (locale, pattern) => {
    const compiled = compileDateFormat(pattern, locale);
    for (const key of ["0001-02-01", "0099-02-01", "2026-02-01", "9999-02-01"]) {
      expect(parseDateText(formatCalendarDate(key, compiled), compiled)).toBe(key);
    }
  });
  it.each(unsupported)("rejects short year expansion for %s %s", (locale, pattern) => {
    expect(() => compileDateFormat(pattern, locale)).toThrow(RangeError);
  });
});
it.each([
  "dd/MM/yy",
  "dd/MM/y",
  "MM/yyyy",
  "yyyy",
  "yyyy-'W'II",
  "YYYY-MM-DD",
  "yyyy-MM-dd HH:mm",
  "yyyy-MM-dd p",
  "yyyy-MM-dd G",
  "yyyy-MM-dd 'unterminated",
  "MMMMM d, yyyy",
])("rejects unsupported format %s", (pattern) => {
  expect(() => compileDateFormat(pattern, enUS)).toThrow(RangeError);
});

// Feed one tail keystroke at a time; which native edits qualify is covered by the Date tests.
function completeSequence(text: string, pattern = "dd/MM/yyyy") {
  const compiled = compileDateFormat(pattern, enGB);
  let value = "";
  const steps: string[] = [];
  for (const character of text) {
    value = completeDateSeparator(value, character, compiled);
    steps.push(value);
  }
  return { value, steps };
}
it("completes fixed numeric boundaries without doubling manually typed literals", () => {
  const sequential = completeSequence("10102026");
  expect(sequential.steps[1]).toBe("10/");
  expect(sequential.steps[3]).toBe("10/10/");
  expect(sequential.value).toBe("10/10/2026");
  expect(completeSequence("10/10/2026").value).toBe("10/10/2026");
  expect(completeSequence("1/1/2026").value).toBe("1/1/2026");
  expect(completeSequence("1/10/2026").value).toBe("1/10/2026");
});
it("uses expanded numeric aliases and explicit quoted separators without guessing order", () => {
  expect(completeSequence("10102026", "P").value).toBe("10/10/2026");
  expect(completeSequence("10102026", "dd'-'MM'-'yyyy").value).toBe("10-10-2026");
  expect(completeSequence("20261010", "yyyy/MM/dd").value).toBe("2026/10/10");
  const american = compileDateFormat("MM/dd/yyyy", enUS);
  expect(completeDateSeparator("1", "0", american)).toBe("10/");
});
it.each(["0001", "0099", "9999"])("retains four-digit calendar year %s", (year) => {
  const result = completeSequence(`${year}0101`, "yyyy-MM-dd");
  expect(result.value).toBe(`${year}-01-01`);
  expect(parseDateText(result.value, compileDateFormat("yyyy-MM-dd", enGB))).toBe(`${year}-01-01`);
});
it("restores a deleted literal only when the next digit is typed", () => {
  const compiled = compileDateFormat("dd/MM/yyyy", enGB);
  expect(completeDateSeparator("10", "1", compiled)).toBe("10/1");
  expect(completeDateSeparator("1/10", "2", compiled)).toBe("1/10/2");
});
it("returns multi-character insertions unchanged", () => {
  const compiled = compileDateFormat("dd/MM/yyyy", enGB);
  for (const data of ["bad01/02/2026!", "10//", "10102026", "00"]) {
    expect(completeDateSeparator("", data, compiled)).toBe(data);
  }
  expect(parseDateText("bad01/02/2026!", compiled)).toBeUndefined();
  expect(parseDateText("10//", compiled)).toBeUndefined();
});
it.each(["d/M/yyyy", "d MMM yyyy", "MMMM d, yyyy", "yyyy'年'MM'月'dd'日'"])(
  "leaves other supported date formats usable without completion: %s",
  (pattern) => {
    const compiled = compileDateFormat(pattern, enGB);
    expect(completeDateSeparator("1", "0", compiled)).toBe("10");
  },
);
it("does not clamp impossible dates or infer a valid year", () => {
  const impossible = completeSequence("31022026").value;
  expect(impossible).toBe("31/02/2026");
  expect(parseDateText(impossible, compileDateFormat("dd/MM/yyyy", enGB))).toBeUndefined();
  const zeroYear = completeSequence("00000101", "yyyy-MM-dd").value;
  expect(zeroYear).toBe("0000-01-01");
  expect(parseDateText(zeroYear, compileDateFormat("yyyy-MM-dd", enGB))).toBeUndefined();
});
