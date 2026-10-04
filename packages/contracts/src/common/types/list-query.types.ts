import type { z } from "zod";

import type {
  FILTER_FIELD_TYPES,
  LIST_PAGINATION,
  PAGE_SIZE_OPTIONS,
} from "#/common/constants/list-query.constants.ts";
import type { FilterFields, createFilterTreeSchema } from "#/common/schemas/filter-tree.schema.ts";

export type { FilterField, FilterFields } from "#/common/schemas/filter-tree.schema.ts";
export type FilterFieldType = (typeof FILTER_FIELD_TYPES)[keyof typeof FILTER_FIELD_TYPES];
export type ListPagination = (typeof LIST_PAGINATION)[keyof typeof LIST_PAGINATION];
export type FilterTree<Fields extends FilterFields = FilterFields> = z.output<
  ReturnType<typeof createFilterTreeSchema<Fields>>
>;
export type FilterTreeInput<Fields extends FilterFields = FilterFields> = z.input<
  ReturnType<typeof createFilterTreeSchema<Fields>>
>;
export type ListItemSchema = z.ZodObject<z.ZodRawShape & { id: z.ZodType }>;
export type ListFieldKey<Item extends ListItemSchema> = Extract<keyof z.output<Item>, string>;
// Null and undefined may accompany text, but cannot be the entire output of a keyword field.
export type ListSearchKey<Item extends ListItemSchema> = {
  [Key in ListFieldKey<Item>]: [NonNullable<z.output<Item>[Key]>] extends [never]
    ? never
    : NonNullable<z.output<Item>[Key]> extends string
      ? Key
      : never;
}[ListFieldKey<Item>];
export type ListSortValue<Fields extends readonly string[]> = Fields[number] | `-${Fields[number]}`;
export type ListPageSize = (typeof PAGE_SIZE_OPTIONS)[number];
export type ListQueryParameter = "page" | "pageSize" | "sort" | "q" | "filter" | "after" | "before";
export type ListQueryConfig<
  Item extends ListItemSchema = ListItemSchema,
  Pagination extends ListPagination = ListPagination,
  Search extends readonly string[] = readonly string[],
  QuickFilters extends z.ZodRawShape = z.ZodRawShape,
  Filters extends FilterFields = FilterFields,
  Sort extends readonly [string, ...string[]] = readonly [string, ...string[]],
> = {
  item: Item;
  pagination: Pagination;
  search: Search;
  quickFilters: QuickFilters;
  filters: Filters;
  sort: Sort;
  defaultSort: ListSortValue<NoInfer<Sort>>;
  defaultPageSize?: ListPageSize;
};

// Consumers constrain a definition structurally; its concrete schemas and field literals stay inferred.
export type ListDefinition = ListQueryConfig & { input: z.ZodType; output: z.ZodType };
