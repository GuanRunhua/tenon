import { z } from "zod";

import {
  DEFAULT_PAGE_SIZE,
  KEYWORD_MAX_LENGTH,
  LIST_PAGINATION,
  MAX_PAGE_SIZE,
} from "#/common/constants/list-query.constants.ts";
import { createFilterTreeSchema } from "#/common/schemas/filter-tree.schema.ts";
import type { FilterFields } from "#/common/schemas/filter-tree.schema.ts";
import { createCursorPageSchema, createOffsetPageSchema } from "#/common/schemas/page.schema.ts";
import type {
  FilterTree,
  FilterTreeInput,
  ListFieldKey,
  ListItemSchema,
  ListPagination,
  ListQueryConfig,
  ListQueryParameter,
  ListSearchKey,
  ListSortValue,
} from "#/common/types/list-query.types.ts";

// Preserve literal descending sort values when mapping the declared field whitelist.
function createDescendingSort<Field extends string>(field: Field): `-${Field}` {
  return `-${field}`;
}

// One declaration supplies the shared request boundary and the matching page response schema.
export function defineListQuery<
  Item extends ListItemSchema,
  const Pagination extends ListPagination,
  const Search extends readonly ListSearchKey<NoInfer<Item>>[],
  const QuickFilters extends z.ZodRawShape,
  const Filters extends FilterFields,
  const Sort extends readonly [ListFieldKey<NoInfer<Item>>, ...ListFieldKey<NoInfer<Item>>[]],
>(
  config: ListQueryConfig<Item, Pagination, Search, QuickFilters, Filters, Sort> & {
    quickFilters: QuickFilters &
      Record<
        | Exclude<keyof QuickFilters, ListFieldKey<NoInfer<Item>>>
        | Extract<keyof QuickFilters, ListQueryParameter>,
        never
      >;
    filters: Filters &
      Record<
        | Exclude<keyof Filters, ListFieldKey<NoInfer<Item>>>
        | Extract<keyof Filters, keyof NoInfer<QuickFilters>>,
        never
      >;
  },
) {
  const sortSchema: z.ZodType<ListSortValue<Sort>, ListSortValue<Sort>> = z.enum([
    ...config.sort,
    ...config.sort.map((field: Sort[number]) => createDescendingSort(field)),
  ]);
  const filterSchema: z.ZodType<
    FilterTree<Filters>,
    FilterTreeInput<Filters>
  > = createFilterTreeSchema(config.filters);
  const commonShape = {
    pageSize: z
      .int()
      .transform((size) => Math.min(MAX_PAGE_SIZE, Math.max(1, size)))
      .default(config.defaultPageSize ?? DEFAULT_PAGE_SIZE),
    sort: sortSchema.optional().transform((sort) => sort ?? config.defaultSort),
    q: z
      .string()
      .trim()
      .max(KEYWORD_MAX_LENGTH)
      .transform((keyword) => keyword || undefined)
      .optional(),
    filter: filterSchema.optional(),
    ...z.object(config.quickFilters).partial().shape,
  };
  const cursorInputSchema = z.object({
    ...commonShape,
    after: z.string().optional(),
    before: z.string().optional(),
  });
  // Check before object parsing reorders keys, so the error names the later supplied cursor.
  const cursorSchema = z.preprocess((input: z.input<typeof cursorInputSchema>, ctx) => {
    if (
      typeof input === "object" &&
      input !== null &&
      "after" in input &&
      "before" in input &&
      input.after !== undefined &&
      input.before !== undefined
    ) {
      const keys = Object.keys(input);
      ctx.addIssue({
        code: "custom",
        path: [keys.indexOf("after") > keys.indexOf("before") ? "after" : "before"],
        message: "Use either after or before",
      });
    }
    return input;
  }, cursorInputSchema);
  const modes = {
    [LIST_PAGINATION.OFFSET]: {
      input: z.object({
        ...commonShape,
        page: z
          .int()
          .transform((page) => Math.max(1, page))
          .default(1),
      }),
      output: createOffsetPageSchema(config.item),
    },
    [LIST_PAGINATION.CURSOR]: { input: cursorSchema, output: createCursorPageSchema(config.item) },
  };
  return { ...config, ...modes[config.pagination] };
}
