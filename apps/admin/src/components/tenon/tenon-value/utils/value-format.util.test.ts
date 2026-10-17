import { expect, expectTypeOf, it, vi } from "vite-plus/test";

import {
  formatDateValue,
  formatMoneyValue,
  formatNumberValue,
  isDecimalString,
  shiftDecimal,
} from "./value-format.util.ts";

it("narrows only validated plain decimals to the native Intl string type", () => {
  const valid = ["0", "-0", "+12", "001.20", "12345678901234567890.12"];
  const invalid = ["", " ", " 12 ", "1e3", "Infinity", "NaN", "0x12", ".2", "2.", "--1", "1_000"];
  expect(valid).toHaveLength(5);
  expect(invalid).toHaveLength(11);
  for (const value of valid) {
    expect(isDecimalString(value)).toBe(true);
    if (!isDecimalString(value)) {
      throw new Error("Expected a guarded decimal");
    }
    expectTypeOf(value).toEqualTypeOf<Intl.StringNumericLiteral>();
    expect(new Intl.NumberFormat("en").format(value)).toBeDefined();
  }
  for (const value of invalid) {
    expect(isDecimalString(value)).toBe(false);
  }
});

it("reuses Intl formatters by language/options and resolved row currency", () => {
  const number = vi.spyOn(Intl, "NumberFormat");
  const date = vi.spyOn(Intl, "DateTimeFormat");
  try {
    formatNumberValue(1, "de-DE", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    formatNumberValue(2, "de-DE", { maximumFractionDigits: 4, minimumFractionDigits: 4 });
    expect(number).toHaveBeenCalledTimes(1);
    const money = { type: "money", currency: (row: { currency: string }) => row.currency } as const;
    formatMoneyValue(1, "fr-CA", money, { currency: "AUD" });
    formatMoneyValue(2, "fr-CA", money, { currency: "AUD" });
    formatMoneyValue(3, "fr-CA", money, { currency: "NZD" });
    expect(number).toHaveBeenCalledTimes(3);
    formatDateValue("2026-10-02", "en-GB", {
      type: "date",
      format: { month: "long", day: "2-digit" },
    });
    formatDateValue("2026-10-03", "en-GB", {
      type: "date",
      format: { day: "2-digit", month: "long" },
    });
    // @date-fns/tz may construct its own offset formatter; this cache owns the requested locale/options.
    expect(date.mock.calls.filter(([language]) => language === "en-GB")).toHaveLength(1);
  } finally {
    number.mockRestore();
    date.mockRestore();
  }
});

it("resolves row currencies and hides or replaces symbols in their locale position", () => {
  for (const language of ["en", "zh-CN", "fr"]) {
    const suffix = language === "fr";
    expect(
      formatMoneyValue(-1234.5, language, { type: "money", currency: "EUR", symbol: false }),
    ).toBe(suffix ? "-1 234,50" : "-1,234.50");
    expect(
      formatMoneyValue(-1234.5, language, { type: "money", currency: "EUR", symbol: "credits" }),
    ).toBe(suffix ? "-1 234,50 credits" : "-credits1,234.50");
  }
  expect(
    formatMoneyValue(1234.5, "en", {
      type: "money",
      currency: "AUD",
      format: { currencyDisplay: "code" },
    }),
  ).toBe("AUD 1,234.50");
  expect(
    formatMoneyValue(1234.5, "en", {
      type: "money",
      currency: "AUD",
      symbol: false,
      format: { currencyDisplay: "code" },
    }),
  ).toBe("1,234.50");
  expect(
    formatMoneyValue(1234.5, "en", {
      type: "money",
      currency: "AUD",
      symbol: "$",
      format: { currencyDisplay: "code" },
    }),
  ).toBe("$ 1,234.50");
  expect(
    formatMoneyValue(
      "123450",
      "en",
      { type: "money", currency: (row) => row.currency, unit: "minor" },
      { currency: "AUD" },
    ),
  ).toBe("A$1,234.50");
  expect(() =>
    formatMoneyValue(1, "en", {
      type: "money",
      currency: (row: { currency: string }) => row.currency,
    }),
  ).toThrow(TypeError);
});

it("shifts money on decimal digits using currency minor units or an explicit scale", () => {
  expect(
    formatMoneyValue("12345678901234567890.12", "en", { type: "money", currency: "AUD" }),
  ).toBe("A$12,345,678,901,234,567,890.12");
  expect(
    formatMoneyValue("12345678901234567890", "en", {
      type: "money",
      currency: "AUD",
      unit: "minor",
    }),
  ).toBe("A$123,456,789,012,345,678.90");
  expect(formatMoneyValue(-123450, "en", { type: "money", currency: "AUD", unit: "minor" })).toBe(
    "-A$1,234.50",
  );
  expect(formatMoneyValue("1234", "en", { type: "money", currency: "JPY", unit: "minor" })).toBe(
    "¥1,234",
  );
  expect(formatMoneyValue("1234567", "en", { type: "money", currency: "KWD", unit: "minor" })).toBe(
    "KWD 1,234.567",
  );
  expect(
    formatMoneyValue("1234567890", "en", {
      type: "money",
      currency: "AUD",
      unit: { scale: 6 },
      format: { maximumFractionDigits: 6 },
    }),
  ).toBe("A$1,234.56789");
  expect(
    formatMoneyValue("125", "en", {
      type: "money",
      currency: "AUD",
      unit: "minor",
      format: { maximumFractionDigits: 0 },
    }),
  ).toBe("A$1");
  expect(formatMoneyValue("1e3", "en", { type: "money", currency: "AUD" })).toBeUndefined();
  expect(formatMoneyValue(1e22, "en", { type: "money", currency: "AUD" })).toBeUndefined();
  expect(shiftDecimal("-1.25", 3)).toBe("-0.00125");
  expect(shiftDecimal("1", -1)).toBeUndefined();
});

it("formats date and dateTime in the active language and browser zone", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Australia/Sydney";
  try {
    expect(formatDateValue("2026-10-02T13:40:54.766Z", "en", "dateTime")).toStrictEqual({
      text: "Oct 2, 2026, 11:40 PM",
      dateTime: "2026-10-02T13:40:54.766Z",
    });
    expect(formatDateValue("2026-10-02T13:40:54.766Z", "en", "date")?.text).toBe("Oct 2, 2026");
    expect(formatDateValue("2026-10-02T13:40:54.766Z", "zh-CN", "dateTime")?.text).toBe(
      "2026年10月2日 23:40",
    );
    expect(formatDateValue("2026-10-02T13:40:54.766Z", "zh-CN", "date")?.text).toBe(
      "2026年10月2日",
    );
    expect(formatDateValue("unreadable", "en", "date")).toBeUndefined();
  } finally {
    if (previous === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previous;
    }
  }
});

it("formats numeric strings exactly and rejects unreadable or exponent values", () => {
  expect(formatNumberValue(1234.5, "en")).toBe("1,234.5");
  expect(formatNumberValue("12345678901234567890.12", "en")).toBe("12,345,678,901,234,567,890.12");
  expect(formatNumberValue(" +1234.5 ", "zh-CN", { minimumFractionDigits: 2 })).toBe("1,234.50");
  expect(formatNumberValue(0, "en")).toBe("0");
  expect(formatNumberValue("1e3", "en")).toBeUndefined();
  expect(formatNumberValue("no", "en")).toBeUndefined();
  expect(formatNumberValue(Infinity, "en")).toBeUndefined();
});

it("keeps calendar-only values unshifted on Intl and pattern paths, including small years", () => {
  for (const timeZone of ["America/Los_Angeles", "Pacific/Kiritimati"]) {
    expect(
      formatDateValue("2026-10-02", "en", {
        type: "dateTime",
        timeZone,
        format: { hour: "2-digit", minute: "2-digit" },
      }),
    ).toStrictEqual({ text: "Oct 2, 2026", dateTime: "2026-10-02" });
    expect(
      formatDateValue("2026-10-02", "en", {
        type: "dateTime",
        timeZone,
        format: "yyyy-MM-dd HH:mm",
      }),
    ).toStrictEqual({ text: "2026-10-02 00:00", dateTime: "2026-10-02" });
    expect(formatDateValue("0001-01-01", "en", { type: "date", timeZone })?.text).toBe("Jan 1, 1");
  }
  expect(formatDateValue("2026-02-30", "en", "date")).toBeUndefined();
  expect(formatDateValue(new Date(NaN), "en", "date")).toBeUndefined();
  expect(formatDateValue({}, "en", "date")).toBeUndefined();
  expect(formatDateValue(0, "en", { type: "date", timeZone: "UTC" })?.dateTime).toBe(
    "1970-01-01T00:00:00.000Z",
  );
});

it("keeps calendar days that the ambient time zone skipped on both formatting paths", () => {
  const previous = process.env.TZ;
  process.env.TZ = "Pacific/Apia";
  try {
    expect(formatDateValue("2011-12-30", "en", "date")).toStrictEqual({
      text: "Dec 30, 2011",
      dateTime: "2011-12-30",
    });
    expect(
      formatDateValue("2011-12-30", "en", {
        type: "dateTime",
        timeZone: "Pacific/Kiritimati",
        format: "yyyy-MM-dd HH:mm",
      }),
    ).toStrictEqual({ text: "2011-12-30 00:00", dateTime: "2011-12-30" });
  } finally {
    if (previous === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = previous;
    }
  }
});

it("supports Intl options and localized Unicode patterns with an explicit timestamp zone", () => {
  const timestamp = "2026-10-02T13:40:54.766Z";
  expect(
    formatDateValue(timestamp, "en", {
      type: "dateTime",
      timeZone: "Pacific/Kiritimati",
      format: {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      },
    })?.text,
  ).toBe("October 3, 2026 at 03:40");
  expect(
    formatDateValue(timestamp, "en", {
      type: "date",
      timeZone: "UTC",
      format: { dateStyle: "short" },
    })?.text,
  ).toBe("10/2/26");
  expect(
    formatDateValue(timestamp, "en", {
      type: "dateTime",
      timeZone: "America/Los_Angeles",
      format: "EEE, MMM d yyyy HH:mm",
    })?.text,
  ).toBe("Fri, Oct 2 2026 06:40");
  expect(
    formatDateValue(timestamp, "zh-CN", {
      type: "dateTime",
      timeZone: "Pacific/Kiritimati",
      format: "EEE, MMM d yyyy HH:mm",
    })?.text,
  ).toBe("周六, 10月 3 2026 03:40");
  expect(() => formatDateValue(timestamp, "en", { type: "date", format: "YYYY-MM-DD" })).toThrow(
    RangeError,
  );
  expect(() => formatDateValue(timestamp, "en", { type: "date", format: "yyyy-MM-DD" })).toThrow(
    RangeError,
  );
});
