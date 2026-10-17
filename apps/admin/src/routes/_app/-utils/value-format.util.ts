import { tz } from "@date-fns/tz";
import { format, parseISO } from "date-fns";

import type {
  DateValueType,
  MoneyValueType,
} from "#/routes/_app/-components/tenon-table/types/tenon-table.types.ts";
import { DATE_FNS_LOCALES } from "#/routes/_app/-constants/date-fns-locale.constants.ts";
import { localeSchema } from "@tenon/contracts/schemas";

const NUMBER_FORMATTERS = new Map<string, Intl.NumberFormat>();
const DATE_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

// Equivalent option objects share a formatter even when their properties were declared in another order.
function getFormatKey(language: string, options: object) {
  return JSON.stringify([
    language,
    Object.entries(options)
      .filter(([, value]) => value !== undefined)
      .sort(([left], [right]) => left.localeCompare(right)),
  ]);
}

// Resolved currency and display options are part of the cache key, not row identity.
function getNumberFormatter(language: string, options: Intl.NumberFormatOptions = {}) {
  const key = getFormatKey(language, options);
  let formatter = NUMBER_FORMATTERS.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(language, options);
    NUMBER_FORMATTERS.set(key, formatter);
  }
  return formatter;
}

// Intl is relatively expensive to construct; language and effective zone/options determine its reuse.
function getDateFormatter(language: string, options: Intl.DateTimeFormatOptions) {
  const key = getFormatKey(language, options);
  let formatter = DATE_FORMATTERS.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, options);
    DATE_FORMATTERS.set(key, formatter);
  }
  return formatter;
}

// The table's empty value, shown as the em dash: missing or an empty string. Zero and false are values.
export function isEmptyValue(value: unknown) {
  return value === null || value === undefined || value === "";
}

// Narrow the accepted decimal grammar to Intl's native exact-string input; never assert a plain string.
export function isDecimalString(value: string): value is Intl.StringNumericLiteral {
  return /^[+-]?\d+(\.\d+)?$/.test(value);
}

// Preserve decimal digits before Intl; exponent notation and unreadable values fall back to raw text.
function parseDecimal(value: unknown): Intl.StringNumericLiteral | undefined {
  if (typeof value !== "number" && typeof value !== "string") {
    return undefined;
  }
  const decimal = String(value).trim();
  return isDecimalString(decimal) ? decimal : undefined;
}

// Intl's decimal-string path preserves significant digits that a Number conversion would lose.
export function formatNumberValue(
  value: unknown,
  language: string,
  options?: Intl.NumberFormatOptions,
): string | undefined {
  const decimal = parseDecimal(value);
  return decimal === undefined ? undefined : getNumberFormatter(language, options).format(decimal);
}

// Move the decimal point without floating-point division, retaining every significant digit.
export function shiftDecimal(value: string, scale: number): Intl.StringNumericLiteral | undefined {
  if (!isDecimalString(value) || !Number.isSafeInteger(scale) || scale < 0) {
    return undefined;
  }
  const sign = value.startsWith("-") ? "-" : "";
  const [integer = "", fraction = ""] = value.replace(/^[+-]/, "").split(".");
  const digits = integer + fraction;
  const position = integer.length - scale;
  let shifted: string;
  if (position <= 0) {
    shifted = `${sign}0.${"0".repeat(-position)}${digits}`;
  } else if (position < digits.length) {
    shifted = `${sign}${digits.slice(0, position)}.${digits.slice(position)}`;
  } else {
    shifted = sign + digits;
  }
  return isDecimalString(shifted) ? shifted : undefined;
}

// The currency determines minor units; display rounding must never change the input amount's unit.
export function formatMoneyValue<TData>(
  value: unknown,
  language: string,
  valueType: MoneyValueType<TData>,
  row?: TData,
): string | undefined {
  const decimal = parseDecimal(value);
  if (decimal === undefined) {
    return undefined;
  }
  let currency: string;
  if (typeof valueType.currency === "function") {
    if (row === undefined) {
      throw new TypeError("A row currency requires a row");
    }
    currency = valueType.currency(row);
  } else {
    currency = valueType.currency;
  }
  let scale = 0;
  if (valueType.unit === "minor") {
    scale =
      getNumberFormatter(language, { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 0;
  } else if (typeof valueType.unit === "object") {
    scale = valueType.unit.scale;
  }
  const amount = shiftDecimal(decimal, scale);
  if (amount === undefined) {
    return undefined;
  }
  const parts = getNumberFormatter(language, {
    ...valueType.format,
    style: "currency",
    currency,
  }).formatToParts(amount);
  return parts
    .flatMap((part, index) => {
      if (part.type === "currency") {
        if (valueType.symbol === false) {
          return [];
        }
        return valueType.symbol ?? part.value;
      }
      // Suffix/code currencies have their own spacing; hiding them must not leave an orphan gap.
      if (
        valueType.symbol === false &&
        part.type === "literal" &&
        /^\s+$/u.test(part.value) &&
        (parts[index - 1]?.type === "currency" || parts[index + 1]?.type === "currency")
      ) {
        return [];
      }
      return part.value;
    })
    .join("");
}

// Keep dates in the active language and ambient browser zone; unreadable values stay raw in cells.
export function formatDateValue(
  value: unknown,
  language: string,
  valueType: "date" | "dateTime" | DateValueType,
): { text: string; dateTime: string } | undefined {
  if (!(value instanceof Date) && typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const calendar =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  let date = value instanceof Date ? value : new Date(value);
  if (calendar) {
    // Some local zones skipped entire calendar days; UTC parsing keeps the declared day intact.
    date = parseISO(`${calendar}T00:00:00Z`, { in: tz("UTC") });
  }
  if (!Number.isFinite(date.getTime())) {
    return undefined;
  }
  const type = typeof valueType === "string" ? valueType : valueType.type;
  const configuration = typeof valueType === "object" ? valueType : undefined;
  const supplied = configuration?.format;
  if (typeof supplied === "string") {
    const locale = localeSchema.parse(language);
    return {
      text: format(date, supplied, {
        locale: DATE_FNS_LOCALES[locale],
        in: !calendar && configuration?.timeZone ? tz(configuration.timeZone) : undefined,
      }),
      dateTime: calendar ?? date.toISOString(),
    };
  }
  let options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" };
  if (type === "dateTime") {
    options.hour = "2-digit";
    options.minute = "2-digit";
  }
  // Intl style shortcuts cannot be combined with individual date/time fields.
  if (supplied?.dateStyle || supplied?.timeStyle) {
    options = {};
  }
  options = { ...options, ...supplied };
  if (configuration?.timeZone) {
    options.timeZone = configuration.timeZone;
  }
  let displayDate = date;
  if (calendar) {
    // A calendar day is not an instant. Preserve years below 100 and remove every time field.
    displayDate = new Date(0);
    displayDate.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
    options.timeZone = "UTC";
    for (const field of [
      "hour",
      "minute",
      "second",
      "fractionalSecondDigits",
      "dayPeriod",
      "timeZoneName",
      "timeStyle",
      "hour12",
      "hourCycle",
    ] as const) {
      delete options[field];
    }
  }
  return {
    text: getDateFormatter(language, options).format(displayDate),
    dateTime: calendar ?? date.toISOString(),
  };
}
