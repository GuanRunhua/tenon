import type { RemixiconComponentType } from "@remixicon/react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CellData, ColumnDef, RowData, TableFeatures } from "@tanstack/react-table";
import type { FlatNamespace, ParseKeys } from "i18next";
import type { ReactNode } from "react";
import type { z } from "zod";

import type { TableActions } from "#/routes/_app/-hooks/use-table-actions.ts";
import type { TableSearchController } from "#/routes/_app/-hooks/use-table-search.ts";
import type { tableSettingsSchema } from "#/routes/_app/-schemas/table-settings.schema.ts";
import type {
  VALUE_TYPES,
  offsetPaginationSchema,
  cursorPaginationSchema,
  SearchConfig,
  ListPagination,
} from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";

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
    mono?: boolean;
    // An icon-only copy button beside each non-empty value, named after the column.
    copyable?: boolean;
    defaultPin?: "start" | "end";
    defaultHidden?: boolean;
    label?: string;
    search?: false | { quickFilter?: boolean; advancedFilter?: boolean };
    grow?: boolean | number;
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
      groups?: readonly { label: string; values: readonly Extract<Value, string>[] }[];
    };
export type TenonTableDefinition = SearchConfig & {
  item: z.ZodObject<z.ZodRawShape & { id: z.ZodType<string> }> & z.ZodType<{ id: string }>;
};
type AdvancedValue<Field> = Field extends {
  type: typeof VALUE_TYPES.ENUM;
  values: readonly string[];
}
  ? Field["values"][number]
  : Field extends { type: typeof VALUE_TYPES.BOOLEAN }
    ? boolean
    : Field extends { type: typeof VALUE_TYPES.NUMBER }
      ? number
      : Field extends { type: typeof VALUE_TYPES.TEXT }
        ? string
        : never;
export type TableFilterLabels<Definition extends TenonTableDefinition> = {
  [Key in Extract<keyof Definition["filters"], string>]?: FilterLabel<
    AdvancedValue<Definition["filters"][Key]>
  >;
};
// One referenced row as the page labels it; the table only shows it and keeps its ID.
export type ReferenceOption = {
  id: string;
  label: string;
  description?: string;
  deleted?: boolean;
};
// One keyword's answer, shaped after the page's own query hook result.
export type ReferenceOptionsResult = {
  options: readonly ReferenceOption[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  hasMore?: boolean;
  refetch?: () => unknown;
};
// A page-owned lookup for one reference field, keeping the table independent of any backend.
export type ReferenceSource = {
  // A stable module-level hook; every mounted picker calls it with its settled keyword.
  useOptions: (keyword: string) => ReferenceOptionsResult;
  // Rows the page already holds, such as current results, label selections no search returned.
  knownOptions?: readonly ReferenceOption[];
  nullOption?: ReferenceOption;
};
type ReferenceFieldKey<Definition extends TenonTableDefinition> = {
  [Key in Extract<keyof Definition["filters"], string>]: Definition["filters"][Key] extends {
    type: typeof VALUE_TYPES.REFERENCE;
  }
    ? Key
    : never;
}[Extract<keyof Definition["filters"], string>];
export type ReferenceSources<Definition extends TenonTableDefinition> = {
  [Key in ReferenceFieldKey<Definition>]?: ReferenceSource;
};
type TablePage<Definition extends TenonTableDefinition, Pagination extends ListPagination> = {
  items: z.output<Definition["item"]>[];
  pagination: Pagination extends "cursor"
    ? z.output<typeof cursorPaginationSchema>
    : z.output<typeof offsetPaginationSchema>;
};
export type TenonTableProps<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination = "offset",
> = {
  table: TableSearchController<Definition, Pagination>;
  query: Pick<
    UseQueryResult<TablePage<NoInfer<Definition>, NoInfer<Pagination>>, Error>,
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
        tools?: { refresh?: boolean; settings?: boolean; fullscreen?: boolean };
        extra?: ReactNode;
      };
  empty?: { title: string; icon: TableIcon } | ReactNode;
  filterLabels?: TableFilterLabels<NoInfer<Definition>>;
  // A reference field without a source is not offered by any filter editor.
  referenceSources?: ReferenceSources<NoInfer<Definition>>;
  actions?: TableActions;
  settings?: TenonTableSettingsProp;
  height?: "viewport" | "auto";
  enableColumnResizing?: boolean;
};
