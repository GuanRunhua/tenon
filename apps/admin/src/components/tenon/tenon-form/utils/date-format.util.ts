import { TZDate, tz } from "@date-fns/tz";
import { format, isValid, parse } from "date-fns";
import type { Locale } from "date-fns";

const UTC_OPTIONS = { in: tz("UTC") };
const REFERENCE_DATE = new TZDate(0, "UTC");
const TOKENS = /do|''|'(?:''|[^'])*'|([A-Za-z])\1*|./gu;
const SUPPORTED_TOKENS = new Set([
  "yyyy",
  "M",
  "MM",
  "MMM",
  "MMMM",
  "L",
  "LL",
  "LLL",
  "LLLL",
  "d",
  "dd",
  "do",
  "E",
  "EE",
  "EEE",
  "EEEE",
]);
type Capture = { token: string; kind: "year" | "month" | "day" | "weekday" };

// Completeness narrows date-fns to unambiguous full calendar dates; date-fns owns validity.
export function compileDateFormat(pattern: string, locale: Locale) {
  const tokens = (pattern.match(TOKENS) ?? []).flatMap((token) => {
    if (/^P{1,4}$/u.test(token)) {
      let width: "short" | "medium" | "long" | "full" = "full";
      if (token.length === 1) {
        width = "short";
      } else if (token.length === 2) {
        width = "medium";
      } else if (token.length === 3) {
        width = "long";
      }
      return locale.formatLong.date({ width }).match(TOKENS) ?? [];
    }
    return [token];
  });
  const counts = { year: 0, month: 0, day: 0, weekday: 0 };
  const captures: Capture[] = [];
  let hint = "";
  const shape = tokens
    .map((token) => {
      if (SUPPORTED_TOKENS.has(token)) {
        let kind: Capture["kind"] = "weekday";
        if (token.startsWith("y")) {
          kind = "year";
        } else if (/^[ML]/u.test(token)) {
          kind = "month";
        } else if (token.startsWith("d")) {
          kind = "day";
        }
        counts[kind] += 1;
        captures.push({ token, kind });
        hint += token.toLowerCase().replaceAll("l", "m");
        if (kind === "year") {
          return "([0-9]{4})";
        }
        return (kind === "month" && token.length <= 2) || (kind === "day" && token !== "do")
          ? "([0-9]{1,2})"
          : "(.+?)";
      }
      if (/^[A-Za-z]/u.test(token) || token === "'") {
        throw new RangeError("Unsupported calendar date format");
      }
      let literal = token;
      if (token === "''") {
        literal = "'";
      } else if (token.startsWith("'")) {
        literal = token.slice(1, -1).replaceAll("''", "'");
      }
      hint += literal;
      return literal.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    })
    .join("");
  if (counts.year !== 1 || counts.month !== 1 || counts.day !== 1 || counts.weekday > 1) {
    throw new RangeError("Calendar date format needs one year, month and day");
  }
  return { pattern: tokens.join(""), locale, captures, shape: new RegExp(`^${shape}$`, "u"), hint };
}
export type CompiledDateFormat = ReturnType<typeof compileDateFormat>;

// Completes one character typed at the end of a fixed numeric format; the caller decides which
// native edits qualify. Any other text returns unchanged as previous + data.
export function completeDateSeparator(
  previous: string,
  data: string,
  compiled: CompiledDateFormat,
): string {
  const raw = previous + data;
  if (data.length !== 1) {
    return raw;
  }
  const pattern = compiled.pattern.replace(/'([/-])'/gu, "$1");
  const match = pattern.match(/^(yyyy|MM|LL|dd)([/-])(yyyy|MM|LL|dd)([/-])(yyyy|MM|LL|dd)$/u);
  if (!match) {
    return raw;
  }
  const [first, firstLiteral, second, secondLiteral] = match.slice(1);
  if (!first || !firstLiteral || !second || !secondLiteral) {
    return raw;
  }
  const boundaries = [
    { width: first.length, literal: firstLiteral },
    { width: second.length, literal: secondLiteral },
  ];
  const isDigit = /^[0-9]$/u.test(data);
  let prefix = "";
  for (const { width, literal } of boundaries) {
    const boundary = new RegExp(`^${prefix}[0-9]{${width}}$`, "u");
    if (isDigit && boundary.test(raw)) {
      return raw + literal;
    }
    // Deletion itself stays native; a later digit resumes the next configured segment.
    if (isDigit && boundary.test(previous)) {
      return previous + literal + data;
    }
    if (
      data === literal &&
      previous.endsWith(literal) &&
      boundary.test(previous.slice(0, -literal.length))
    ) {
      return previous;
    }
    prefix += `[0-9]{${width === 4 ? 4 : "1,2"}}${literal}`;
  }
  return raw;
}

// Canonical strings are calendar identities, including early years and skipped local days.
export function parseCanonicalDate(raw: unknown): Date | undefined {
  if (typeof raw !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(raw)) {
    return undefined;
  }
  const date = parse(raw, "yyyy-MM-dd", REFERENCE_DATE, UTC_OPTIONS);
  return isValid(date) &&
    date.getFullYear() >= 1 &&
    date.getFullYear() <= 9999 &&
    format(date, "yyyy-MM-dd", UTC_OPTIONS) === raw
    ? date
    : undefined;
}

// Numeric day/month may be unpadded; named tokens must match their full configured spelling.
export function parseDateText(raw: string, compiled: CompiledDateFormat): string | undefined {
  const match = raw.match(compiled.shape);
  if (!match) {
    return undefined;
  }
  const options = { ...UTC_OPTIONS, locale: compiled.locale };
  const date = parse(raw, compiled.pattern, REFERENCE_DATE, options);
  if (!isValid(date) || date.getFullYear() < 1 || date.getFullYear() > 9999) {
    return undefined;
  }
  for (const [index, { token, kind }] of compiled.captures.entries()) {
    if (
      kind === "year" ||
      token === "do" ||
      kind === "weekday" ||
      (kind === "month" && token.length > 2)
    ) {
      const actual = match[index + 1];
      if (
        actual?.toLocaleLowerCase(compiled.locale.code) !==
        format(date, token, options).toLocaleLowerCase(compiled.locale.code)
      ) {
        return undefined;
      }
    }
  }
  return format(date, "yyyy-MM-dd", UTC_OPTIONS);
}

// Formatting reads a private UTC calendar date, never the public model timestamp.
export function formatCalendarDate(key: string, compiled: CompiledDateFormat): string {
  const date = parseCanonicalDate(key);
  return date ? format(date, compiled.pattern, { ...UTC_OPTIONS, locale: compiled.locale }) : key;
}
