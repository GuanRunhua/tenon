import { createColumnHelper } from "@tanstack/react-table";
import type { ColumnHelper, ColumnMeta, IdentifiedColumnDef } from "@tanstack/react-table";
import type { z } from "zod";

import type {
  BooleanOptions,
  DateValueType,
  EnumOptions,
  MoneyUnit,
} from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { VALUE_TYPES } from "@tenon/contracts";
import type { ListFieldKey, SearchConfig, ValueType } from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";

type Row<Config extends SearchConfig> = z.output<Config["item"]>;
type Features = typeof TENON_TABLE_FEATURES;
type Kind<
  Config extends SearchConfig,
  Key extends ListFieldKey<Config["item"]>,
> = Key extends keyof Config["fields"]
  ? Config["fields"][Key]["valueType"]
  : typeof VALUE_TYPES.TEXT;
type Presentation<Config extends SearchConfig, Key extends ListFieldKey<Config["item"]>> =
  Kind<Config, Key> extends typeof VALUE_TYPES.ENUM
    ? { enumOptions: EnumOptions<Extract<NonNullable<Row<Config>[Key]>, string>> }
    : Kind<Config, Key> extends typeof VALUE_TYPES.MONEY
      ? {
          currency: string | ((row: Row<Config>) => string);
          unit?: MoneyUnit;
          symbol?: false | string;
          format?: Omit<Intl.NumberFormatOptions, "style" | "currency">;
        }
      : Kind<Config, Key> extends typeof VALUE_TYPES.DATE | typeof VALUE_TYPES.DATE_TIME
        ? Omit<DateValueType, "type">
        : Kind<Config, Key> extends typeof VALUE_TYPES.NUMBER
          ? { format?: Intl.NumberFormatOptions }
          : Kind<Config, Key> extends typeof VALUE_TYPES.BOOLEAN
            ? { booleanOptions?: BooleanOptions }
            : object;
export type TableColumnOptions<Config extends SearchConfig> = {
  [Key in ListFieldKey<Config["item"]>]?: Omit<
    IdentifiedColumnDef<Features, Row<Config>, Row<Config>[Key]>,
    "meta"
  > & {
    meta?: Omit<ColumnMeta<Features, Row<Config>, Row<Config>[Key]>, "valueType">;
  } & Presentation<Config, Key>;
};
type RuntimePresentation<Data> = {
  meta?: { label?: string };
  enumOptions?: EnumOptions<string>;
  booleanOptions?: BooleanOptions;
  currency?: string | ((row: Data) => string);
  unit?: MoneyUnit;
  symbol?: false | string;
  format?: string | (Intl.NumberFormatOptions & Intl.DateTimeFormatOptions);
  timeZone?: string;
  relative?: DateValueType["relative"];
};
type NativeColumn<Data extends object> = ReturnType<
  ColumnHelper<Features, Data>["columns"]
>[number];

// The configured kind supplies renderer metadata while the page supplies only its presentation.
function getValueType<Data extends object>(
  kind: ValueType | undefined,
  options: RuntimePresentation<Data>,
): NonNullable<NativeColumn<Data>["meta"]>["valueType"] {
  switch (kind) {
    case VALUE_TYPES.ENUM:
      if (!options.enumOptions) {
        throw new Error("Enum columns require a complete presentation map");
      }
      return { type: kind, options: options.enumOptions };
    case VALUE_TYPES.MONEY:
      if (!options.currency || typeof options.format === "string") {
        throw new Error("Money columns require currency and number formatting");
      }
      return {
        type: kind,
        currency: options.currency,
        unit: options.unit,
        symbol: options.symbol,
        format: options.format,
      };
    case VALUE_TYPES.NUMBER:
      if (typeof options.format === "string") {
        throw new Error("Number columns require number formatting");
      }
      return { type: kind, format: options.format };
    case VALUE_TYPES.DATE:
    case VALUE_TYPES.DATE_TIME:
      return {
        type: kind,
        ...(options.format === undefined ? {} : { format: options.format }),
        ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
        ...(options.relative === undefined ? {} : { relative: options.relative }),
      };
    case VALUE_TYPES.BOOLEAN:
      return options.booleanOptions ? { type: kind, options: options.booleanOptions } : kind;
    default:
      return VALUE_TYPES.TEXT;
  }
}

// Reverse mapping keeps every native cell callback tied to its authoritative item field.
export function createTableColumns<Config extends SearchConfig, const Options extends object>(
  config: Config,
  options: {
    [Key in keyof Options]: Key extends ListFieldKey<Config["item"]>
      ? TableColumnOptions<NoInfer<Config>>[Key]
      : never;
  },
): ReturnType<ColumnHelper<Features, Row<Config>>["columns"]> {
  const helper = createColumnHelper<Features, Row<Config>>();
  const columns = [];
  for (const key in options) {
    const option = options[key];
    if (!option) {
      continue;
    }
    const presentation: RuntimePresentation<Row<Config>> = option;
    const {
      enumOptions: _enumOptions,
      booleanOptions: _booleanOptions,
      currency: _currency,
      unit: _unit,
      symbol: _symbol,
      format: _format,
      timeZone: _timeZone,
      relative: _relative,
      ...native
    } = { ...option, ...presentation };
    columns.push({
      ...native,
      id: option.id ?? key.replaceAll(".", "_"),
      accessorKey: key,
      accessorFn: (row: Row<Config>) => row[key],
      meta: {
        ...option.meta,
        valueType: getValueType(config.fields[key]?.valueType, presentation),
      },
    });
  }
  return helper.columns(columns);
}
