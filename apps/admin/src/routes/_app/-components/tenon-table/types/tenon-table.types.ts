import type { RemixiconComponentType } from "@remixicon/react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CellData, ColumnDef, RowData, TableFeatures } from "@tanstack/react-table";
import type { FlatNamespace, ParseKeys } from "i18next";
import type { ReactNode } from "react";
import type { z } from "zod";

import type { TENON_TABLE_FEATURES } from "#/routes/_app/-components/tenon-table/constants/tenon-table.constants.ts";
import type { TableActions } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { useTableSearch } from "#/routes/_app/-hooks/use-table-search.ts";
import type { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";
import type { FILTER_FIELD_TYPES, offsetPaginationSchema } from "@tenon/contracts";

export type TableIcon = RemixiconComponentType;
export type EnumLabel = Extract<ParseKeys<FlatNamespace[]>, `${FlatNamespace}:${string}`>;
export type EnumOptions<Value extends string> = Readonly<
  Record<
    Value,
    {
      label: EnumLabel;
      icon?: TableIcon;
      tone?: "neutral" | "positive" | "warning" | "danger";
    }
  >
>;
export type DateValueType = {
  type: "date" | "dateTime";
  format?: string | Intl.DateTimeFormatOptions;
  timeZone?: string;
};
/** Major = dollars; minor = the currency's cents (JPY 0, AUD 2, KWD 3); scale 6 = micros. */
export type MoneyUnit = "major" | "minor" | { scale: number };
export type MoneyValueType<TData> = {
  type: "money";
  currency: string | ((row: TData) => string);
  unit?: MoneyUnit;
  symbol?: false | string;
  format?: Omit<Intl.NumberFormatOptions, "style" | "currency">;
};
export type TenonValueType<TData, TValue> =
  | "text"
  | { type: "text" }
  | ([NonNullable<TValue>] extends [string | number | Date]
      ? "date" | "dateTime" | DateValueType
      : never)
  | ([NonNullable<TValue>] extends [number | string]
      ? "number" | { type: "number"; format?: Intl.NumberFormatOptions } | MoneyValueType<TData>
      : never)
  | ([NonNullable<TValue>] extends [string]
      ? { type: "enum"; options: EnumOptions<NonNullable<TValue>> }
      : never);

// Extend the native TValue-aware metadata; feature-local slots would bypass this declaration.
declare module "@tanstack/react-table" {
  interface ColumnMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData = CellData,
  > {
    valueType?: TenonValueType<TData, TValue>;
    align?: "start" | "end";
    empty?: ReactNode;
    defaultPin?: "start" | "end";
    defaultHidden?: boolean;
    label?: string;
  }
}

export type TenonTableSettings = z.infer<typeof tableSettingsSchema>;
export type TenonTableSettingsProp =
  | { persistenceKey: string; onChange?: (next: TenonTableSettings | null) => void; value?: never }
  | {
      value: TenonTableSettings | null;
      onChange: (next: TenonTableSettings | null) => void;
      persistenceKey?: never;
    };

export type FilterValue = string | number | boolean;
export type FilterLabel<Value> =
  | string
  | {
      label?: string;
      options?: readonly { value: Value; label: string }[];
      allLabel?: string;
    };
export type TenonTableDefinition = Parameters<typeof useTableSearch>[0] & {
  output: z.ZodType<{
    items: { id: string }[];
    pagination: z.output<typeof offsetPaginationSchema>;
  }>;
};
type AdvancedValue<Field> = Field extends {
  type: typeof FILTER_FIELD_TYPES.ENUM;
  values: readonly string[];
}
  ? Field["values"][number]
  : Field extends { type: typeof FILTER_FIELD_TYPES.BOOLEAN }
    ? boolean
    : never;
export type TableFilterLabels<Definition extends TenonTableDefinition> = {
  [
    Key in Extract<keyof Definition["quickFilters"] | keyof Definition["filters"], string>
  ]?: FilterLabel<
    Key extends keyof Definition["quickFilters"]
      ? Extract<z.output<Definition["quickFilters"][Key]>, FilterValue>
      : Key extends keyof Definition["filters"]
        ? AdvancedValue<Definition["filters"][Key]>
        : never
  >;
};
type TablePage<Definition extends TenonTableDefinition> = {
  items: z.output<Definition["item"]>[];
  pagination: z.output<typeof offsetPaginationSchema>;
};
export type TenonTableProps<Definition extends TenonTableDefinition> = {
  table: ReturnType<typeof useTableSearch<Definition>>;
  query: Pick<
    UseQueryResult<TablePage<NoInfer<Definition>>, Error>,
    | "data"
    | "error"
    | "isError"
    | "isPending"
    | "isSuccess"
    | "isFetching"
    | "isPlaceholderData"
    | "isFetchedAfterMount"
    | "refetch"
  >;
  columns: ColumnDef<typeof TENON_TABLE_FEATURES, z.output<NoInfer<Definition>["item"]>>[];
  label: string;
  toolbar?:
    | false
    | {
        search?: boolean | { placeholder: string };
        quickFilters?: boolean;
        advancedFilter?: boolean;
        tools?: { refresh?: boolean; density?: boolean; columns?: boolean; fullscreen?: boolean };
        extra?: ReactNode;
      };
  empty?: { title: string; icon: TableIcon } | ReactNode;
  filterLabels?: TableFilterLabels<NoInfer<Definition>>;
  actions?: TableActions;
  settings?: TenonTableSettingsProp;
  height?: "viewport" | "auto";
};
