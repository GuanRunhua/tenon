import type { z } from "zod";

import type {
  VALUE_TYPES,
  LIST_PAGINATION,
  PAGE_SIZE_OPTIONS,
} from "#/common/constants/list-query.constants.ts";
import type {
  FilterField,
  FilterFields,
  createFilterTreeSchema,
} from "#/common/schemas/filter-tree.schema.ts";

export type { FilterField, FilterFields } from "#/common/schemas/filter-tree.schema.ts";
export type ValueType = (typeof VALUE_TYPES)[keyof typeof VALUE_TYPES];
export type ListPagination = (typeof LIST_PAGINATION)[keyof typeof LIST_PAGINATION];
export type FilterTree<Fields extends FilterFields = FilterFields> = z.output<
  ReturnType<typeof createFilterTreeSchema<Fields>>
>;
export type FilterTreeInput<Fields extends FilterFields = FilterFields> = z.input<
  ReturnType<typeof createFilterTreeSchema<Fields>>
>;
export type ListItemSchema = z.ZodObject<z.ZodRawShape & { id: z.ZodType }>;
export type ListFieldKey<Item extends ListItemSchema> = Extract<keyof z.output<Item>, string>;
export type ListSortValue<Fields extends readonly string[]> = Fields[number] | `-${Fields[number]}`;
export type ListPageSize = (typeof PAGE_SIZE_OPTIONS)[number];
export type ListQueryParameter =
  | "pagination"
  | "page"
  | "pageSize"
  | "sort"
  | "q"
  | "filter"
  | "after"
  | "before";
export type SearchField = {
  valueType: ValueType;
  keyword?: boolean | "localizedText";
  search?: boolean;
  sort?: boolean;
};
type ValueKind<Value> =
  | "text"
  | (NonNullable<Value> extends string | number | Date ? "date" | "dateTime" : never)
  | (NonNullable<Value> extends string | number ? "number" | "money" : never)
  | (NonNullable<Value> extends string ? "enum" : never)
  | (NonNullable<Value> extends boolean ? "boolean" : never);
type IsLocalizedText<Value> = [Value] extends [{ en: string }]
  ? Value extends readonly unknown[]
    ? false
    : [Exclude<Value[keyof Value], string | undefined>] extends [never]
      ? true
      : false
  : false;
// References name related rows by UUID string and enable membership filters only.
type ReferenceFieldFor<Value> = [NonNullable<Value>] extends [never]
  ? never
  : NonNullable<Value> extends string
    ? { valueType: "reference"; keyword?: false; search?: boolean; sort?: false }
    : never;
type FieldFor<Value> =
  IsLocalizedText<Value> extends true
    ? { valueType: "text"; keyword?: false | "localizedText"; search?: false; sort?: false }
    :
        | ({ valueType: ValueKind<Value>; sort?: boolean } & ([NonNullable<Value>] extends [never]
            ? { keyword?: false }
            : NonNullable<Value> extends string
              ? { keyword?: boolean }
              : { keyword?: false }) & { search?: boolean })
        | ReferenceFieldFor<Value>;
export type SearchFields<Item extends ListItemSchema = ListItemSchema> = {
  [Key in ListFieldKey<Item>]?: FieldFor<z.output<Item>[Key]>;
};
export type SearchSortKey<Fields> = Extract<
  { [Key in keyof Fields]: Fields[Key] extends { sort: true } ? Key : never }[keyof Fields],
  string
>;
export type SearchCapabilityKey<Fields, Capability extends "keyword" | "search" | "sort"> = Extract<
  {
    [Key in keyof Fields]: Fields[Key] extends Record<
      Capability,
      Capability extends "keyword" ? true | "localizedText" : true
    >
      ? Key
      : never;
  }[keyof Fields],
  string
>;
type QueryValueType<Kind> = Kind extends "date"
  ? "dateTime"
  : Kind extends "money"
    ? "number"
    : Kind;
export type SearchFilterFields<Fields> = {
  [Key in keyof Fields as Fields[Key] extends { search: true } ? Key : never]: FilterField & {
    type: Fields[Key] extends { valueType: infer Kind } ? QueryValueType<Kind> : never;
  };
};
// Metadata is derived from fields; callers never supply independent whitelists or a pagination mode.
export type SearchConfig = {
  item: ListItemSchema;
  fields: Readonly<Record<string, SearchField>>;
  defaultSort: string;
  defaultPageSize?: ListPageSize;
  search: readonly string[];
  filters: FilterFields;
  sort: readonly string[];
  input: z.ZodType;
  output: z.ZodType;
  offsetInput: z.ZodType;
  cursorInput: z.ZodType;
  offsetOutput: z.ZodType;
  cursorOutput: z.ZodType;
};
