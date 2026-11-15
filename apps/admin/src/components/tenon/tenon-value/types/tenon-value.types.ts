import type { RemixiconComponentType } from "@remixicon/react";
import type { FlatNamespace, ParseKeys } from "i18next";

import type { StatusRole } from "#/lib/theme/theme.constants.ts";
import type { VALUE_TYPES } from "@tenon/contracts";

export type EnumLabel = Extract<ParseKeys<FlatNamespace[]>, `${FlatNamespace}:${string}`>;
export type EnumOptions<Value extends string> = Readonly<
  Record<
    Value,
    {
      label: EnumLabel;
      icon?: RemixiconComponentType;
      tone?: StatusRole | "neutral";
    }
  >
>;
// Keyed by the value's string form, so a boolean column reuses the enum badge presentation.
export type BooleanOptions = EnumOptions<"true" | "false">;
// `relative` words an instant ("3 hours ago") with the full date and time on hover; from
// `cutoffDays` (default 7) calendar days it shows the date. Calendar-only values stay absolute.
export type DateValueType = {
  type: typeof VALUE_TYPES.DATE | typeof VALUE_TYPES.DATE_TIME;
  format?: string | Intl.DateTimeFormatOptions;
  timeZone?: string;
  relative?: boolean | { cutoffDays?: number };
};
/** Major = dollars; minor = the currency's cents (JPY 0, AUD 2, KWD 3); scale 6 = micros. */
export type MoneyUnit = "major" | "minor" | { scale: number };
export type MoneyValueType<TData> = {
  type: typeof VALUE_TYPES.MONEY;
  currency: string | ((row: TData) => string);
  unit?: MoneyUnit;
  symbol?: false | string;
  format?: Omit<Intl.NumberFormatOptions, "style" | "currency">;
};
export type TenonValueType<TData, TValue> =
  | typeof VALUE_TYPES.TEXT
  | { type: typeof VALUE_TYPES.TEXT }
  | ([NonNullable<TValue>] extends [string | number | Date]
      ? typeof VALUE_TYPES.DATE | typeof VALUE_TYPES.DATE_TIME | DateValueType
      : never)
  | ([NonNullable<TValue>] extends [number | string]
      ?
          | typeof VALUE_TYPES.NUMBER
          | { type: typeof VALUE_TYPES.NUMBER; format?: Intl.NumberFormatOptions }
          | MoneyValueType<TData>
      : never)
  | ([NonNullable<TValue>] extends [string]
      ? { type: typeof VALUE_TYPES.ENUM; options: EnumOptions<NonNullable<TValue>> }
      : never)
  | ([NonNullable<TValue>] extends [boolean]
      ? typeof VALUE_TYPES.BOOLEAN | { type: typeof VALUE_TYPES.BOOLEAN; options?: BooleanOptions }
      : never);
