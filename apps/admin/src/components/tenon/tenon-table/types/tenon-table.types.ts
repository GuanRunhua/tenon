import type { RemixiconComponentType } from "@remixicon/react";
import type { QueryKey } from "@tanstack/react-query";
import type { CellData, ColumnDef, RowData, TableFeatures } from "@tanstack/react-table";
import type { ReactNode } from "react";
import type { z } from "zod";

import type {
  TenonFormSelectSource,
  TenonFormSelectQueryData,
} from "#/components/tenon/tenon-form/types/tenon-form-fields.types.ts";
import type { TenonValueType } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import type { VALUE_TYPES, SearchConfig, ListPagination } from "@tenon/contracts";

import type { TENON_TABLE_FEATURES } from "../constants/tenon-table.constants.ts";
import type { TableSearchController } from "../hooks/use-table-search.ts";
import type { tableSettingsSchema } from "../schemas/table-settings.schema.ts";
import type { TablePresentationActions } from "./table-actions.types.ts";
import type { TableConfig } from "./table-config.types.ts";

export type TableIcon = RemixiconComponentType;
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
    // This column takes the leftover table width instead of the widest data column.
    fill?: boolean;
    // In cards, "title" heads each card instead of the first visible data column; "hidden" leaves
    // the column out of the cards.
    card?: "title" | "hidden";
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
export type ReferenceMemberOption = ReferenceOption & { value: string };
export type ReferenceDefinition<
  FnData,
  QueryError,
  Data,
  Key extends QueryKey,
> = TenonFormSelectSource<ReferenceMemberOption, never, FnData, QueryError, Data, Key>;
export type ReferenceQueryDefinition<FnData, QueryError, Data, Key extends QueryKey> = {
  getQueryOptions: ReferenceDefinition<FnData, QueryError, Data, Key>["getQueryOptions"];
  transform: (data: TenonFormSelectQueryData<FnData, Data>) => {
    options: readonly ReferenceOption[];
    isTruncated?: boolean;
  };
  knownOptions?: readonly ReferenceOption[];
  nullOption?: ReferenceOption;
};
type ReferenceConsumer<Result> = <FnData, QueryError, Data, Key extends QueryKey>(
  definition: ReferenceDefinition<FnData, QueryError, Data, Key>,
) => Result;
// The constructor keeps each source's exact native query types inside a heterogeneous dictionary.
export type ReferenceSource = {
  withDefinition: <Result>(consumer: ReferenceConsumer<Result>) => Result;
  getOption: (id: string) => ReferenceOption | undefined;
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
export type TenonTableProps<
  Definition extends TenonTableDefinition,
  Pagination extends ListPagination = "offset",
> = {
  // The controller of a table binding carries its search state and the list query together.
  table: TableSearchController<TableConfig<Definition, Pagination>>;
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
  actions?: TablePresentationActions;
  settings?: TenonTableSettingsProp;
  height?: "viewport" | "auto";
  // Undefined inherits the global delay; zero reveals table indicators immediately.
  loadingDelayMs?: number;
  enableColumnResizing?: boolean;
  // A row click or the appended chevron opens the record; rows memoise on this callback.
  onRowOpen?: (record: z.output<NoInfer<Definition>["item"]>) => void;
  // "auto" shows a card per record below 768px and the table from there.
  layout?: "auto" | "table" | "cards";
};
