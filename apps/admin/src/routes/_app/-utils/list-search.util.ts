import { z } from "zod";

import { DEFAULT_PAGE_SIZE, KEYWORD_MAX_LENGTH, PAGE_SIZE_OPTIONS } from "@tenon/contracts";
import type { ListDefinition } from "@tenon/contracts";

import { createCalendarFilterTreeSchema } from "./filter-tree.util.ts";

// URL values are independent fallbacks; an invalid rule discards the entire result-set tree.
export function createListSearchSchema<Definition extends ListDefinition>(definition: Definition) {
  const sort: Definition["sort"] = definition.sort;
  const sortSchema = z.union([z.enum(sort), z.templateLiteral(["-", z.enum(sort)])]);
  const quickFilters: Definition["quickFilters"] = definition.quickFilters;
  const filters: Definition["filters"] = definition.filters;
  const quickSchema = z.preprocess((input: unknown) => {
    if (typeof input !== "object" || input === null) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(quickFilters).flatMap(([key, schema]) => {
        if (!Object.hasOwn(input, key)) {
          return [];
        }
        const result = z.safeParse(schema, Reflect.get(input, key));
        return result.success ? [[key, result.data]] : [];
      }),
    );
  }, z.object(quickFilters).partial());
  const defaultPageSize = definition.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  return z
    .object({
      page: z.int().min(1).optional().catch(undefined),
      pageSize: z
        .union(PAGE_SIZE_OPTIONS.map((value) => z.literal(value)))
        .optional()
        .catch(undefined),
      sort: sortSchema.optional().catch(undefined),
      q: z.string().trim().max(KEYWORD_MAX_LENGTH).optional().catch(undefined),
      filter: createCalendarFilterTreeSchema(filters).optional().catch(undefined),
    })
    .transform((search) => {
      if (search.page === undefined || search.page === 1) {
        delete search.page;
      }
      if (search.pageSize === undefined || search.pageSize === defaultPageSize) {
        delete search.pageSize;
      }
      if (search.sort === undefined) {
        delete search.sort;
      }
      if (!search.q) {
        delete search.q;
      }
      if (search.filter === undefined) {
        delete search.filter;
      }
      return search;
    })
    .and(quickSchema);
}
