import type { z } from "zod";

import type {
  VALUE_TYPES,
  LIST_PAGINATION,
  PAGE_SIZE_OPTIONS,
} from "#/common/constants/list-query.constants.ts";
import type {
  FilterField,
  FilterFields,
  FilterTreeForKey,
  FilterTreeSchema,
} from "#/common/schemas/filter-tree.schema.ts";
import type { CursorPageSchema, OffsetPageSchema } from "#/common/schemas/page.schema.ts";

export type {
  FilterField,
  FilterFields,
  FilterTreeForKey,
  FilterTreeSchema,
} from "#/common/schemas/filter-tree.schema.ts";
export type ValueType = (typeof VALUE_TYPES)[keyof typeof VALUE_TYPES];
export type ListPagination = (typeof LIST_PAGINATION)[keyof typeof LIST_PAGINATION];
// Keep structural comparison across narrow FilterFields subtypes instead of keyof contravariance.
export type FilterTree<Fields extends FilterFields = FilterFields> =
  | FilterTreeForKey<Extract<keyof Fields, string>>
  | (Fields extends never ? never : never);
export type ListItemSchema = z.ZodObject<z.ZodRawShape & { id: z.ZodType }>;
export type ListFieldKey<Item extends ListItemSchema> = Extract<keyof z.output<Item>, string>;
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
  filter?: boolean;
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
    ? { valueType: "reference"; keyword?: false; filter?: boolean; sort?: false }
    : never;
type FieldFor<Value> =
  IsLocalizedText<Value> extends true
    ? { valueType: "text"; keyword?: false | "localizedText"; filter?: false; sort?: false }
    :
        | ({ valueType: ValueKind<Value>; sort?: boolean } & ([NonNullable<Value>] extends [never]
            ? { keyword?: false }
            : NonNullable<Value> extends string
              ? { keyword?: boolean }
              : { keyword?: false }) & { filter?: boolean })
        | ReferenceFieldFor<Value>;
export type SearchFields<Item extends ListItemSchema = ListItemSchema> = {
  [Key in ListFieldKey<Item>]?: FieldFor<z.output<Item>[Key]>;
};
export type SearchSortKey<Fields> = Extract<
  { [Key in keyof Fields]: Fields[Key] extends { sort: true } ? Key : never }[keyof Fields],
  string
>;
export type SearchCapabilityKey<Fields, Capability extends "keyword" | "filter" | "sort"> = Extract<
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
  [Key in keyof Fields as Fields[Key] extends { filter: true } ? Key : never]: FilterField & {
    type: Fields[Key] extends { valueType: infer Kind } ? QueryValueType<Kind> : never;
  };
};
// Metadata is derived from fields; callers never supply independent whitelists or a pagination mode.
export type SearchSortParam<Fields> = SearchSortKey<Fields> | `-${SearchSortKey<Fields>}`;

export type SearchOffsetInputSchema<Fields> = z.ZodObject<{
  pageSize: z.ZodDefault<z.ZodPipe<z.ZodInt, z.ZodTransform<number, number>>>;
  sort: z.ZodPipe<
    z.ZodOptional<z.ZodType<SearchSortParam<Fields>, SearchSortParam<Fields>>>,
    z.ZodTransform<SearchSortParam<Fields>, SearchSortParam<Fields> | undefined>
  >;
  q: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string | undefined, string>>>;
  filter: z.ZodOptional<FilterTreeSchema<SearchFilterFields<Fields>>>;
  pagination: z.ZodDefault<z.ZodLiteral<"offset">>;
  page: z.ZodDefault<z.ZodPipe<z.ZodInt, z.ZodTransform<number, number>>>;
  after: z.ZodOptional<z.ZodNever>;
  before: z.ZodOptional<z.ZodNever>;
}>;

export type SearchCursorShapeSchema<Fields> = z.ZodObject<{
  pageSize: z.ZodDefault<z.ZodPipe<z.ZodInt, z.ZodTransform<number, number>>>;
  sort: z.ZodPipe<
    z.ZodOptional<z.ZodType<SearchSortParam<Fields>, SearchSortParam<Fields>>>,
    z.ZodTransform<SearchSortParam<Fields>, SearchSortParam<Fields> | undefined>
  >;
  q: z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string | undefined, string>>>;
  filter: z.ZodOptional<FilterTreeSchema<SearchFilterFields<Fields>>>;
  pagination: z.ZodLiteral<"cursor">;
  page: z.ZodOptional<z.ZodNever>;
  after: z.ZodOptional<z.ZodString>;
  before: z.ZodOptional<z.ZodString>;
}>;

export type SearchCursorInputSchema<Fields> = z.ZodPipe<
  z.core.$ZodTransform<unknown, z.input<SearchCursorShapeSchema<Fields>>>,
  SearchCursorShapeSchema<Fields>
>;

export type SearchInputSchema<Fields> = z.ZodTransform<
  z.output<SearchOffsetInputSchema<Fields>> | z.output<SearchCursorInputSchema<Fields>>,
  z.input<SearchOffsetInputSchema<Fields>> | z.input<SearchCursorInputSchema<Fields>>
>;

export type TypedSearchConfig<Item extends ListItemSchema, Fields extends SearchFields<Item>> = {
  item: Item;
  fields: Fields;
  defaultSort: SearchSortParam<Fields>;
  defaultPageSize?: ListPageSize;
  keywordFields: SearchCapabilityKey<Fields, "keyword">[];
  filters: SearchFilterFields<Fields>;
  sort: SearchSortKey<Fields>[];
  input: SearchInputSchema<Fields>;
  output: z.ZodUnion<[OffsetPageSchema<Item>, CursorPageSchema<Item>]>;
  offsetInput: SearchOffsetInputSchema<Fields>;
  cursorInput: SearchCursorInputSchema<Fields>;
  offsetOutput: OffsetPageSchema<Item>;
  cursorOutput: CursorPageSchema<Item>;
};

export type SearchConfig = {
  item: ListItemSchema;
  fields: Readonly<Record<string, SearchField>>;
  defaultSort: string;
  defaultPageSize?: ListPageSize;
  keywordFields: readonly string[];
  filters: FilterFields;
  sort: readonly string[];
  input: z.ZodType;
  output: z.ZodType;
  offsetInput: z.ZodType;
  cursorInput: z.ZodType;
  offsetOutput: z.ZodType;
  cursorOutput: z.ZodType;
};
