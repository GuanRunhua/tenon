import { z } from "zod";

import type { ListSearch, ListSearchOptions } from "#/routes/_app/-types/list-search.types.ts";
import {
  DEFAULT_PAGE_SIZE,
  KEYWORD_MAX_LENGTH,
  PAGE_SIZE_OPTIONS,
  VALUE_TYPES,
} from "@tenon/contracts";
import type { ListPagination, SearchConfig } from "@tenon/contracts";

import { createCalendarFilterTreeSchema } from "./filter-tree.util.ts";
import {
  getOrdinaryFilterValues,
  getOrdinaryValueSchema,
  isMembershipField,
  toOrdinaryFilterTree,
} from "./ordinary-filter.util.ts";

// Own every generated field key and protocol position, including positions of the other caller mode.
export function getListOwnedKeys(config: SearchConfig) {
  return new Set([
    "pagination",
    "page",
    "pageSize",
    "sort",
    "q",
    "filter",
    "after",
    "before",
    ...Object.entries(config.filters).flatMap(([key, field]) =>
      field.type === VALUE_TYPES.DATE_TIME ? [key, `${key}.from`, `${key}.to`] : [key],
    ),
  ]);
}

// The generated parser checks common values, flat kinds and caller-owned navigation positions.
function hasListSearchShape<Config extends SearchConfig, Pagination extends ListPagination>(
  search: Record<string, unknown>,
  config: Config,
  pagination: ListPagination,
): search is ListSearch<Config, Pagination> {
  if (
    Object.hasOwn(search, "pagination") ||
    (pagination === "cursor"
      ? Object.hasOwn(search, "page")
      : Object.hasOwn(search, "after") || Object.hasOwn(search, "before"))
  ) {
    return false;
  }
  if (Object.keys(search).some((key) => !getListOwnedKeys(config).has(key))) {
    return false;
  }
  if (search.filter !== undefined) {
    return createCalendarFilterTreeSchema<Config["filters"]>(config.filters).safeParse(
      search.filter,
    ).success;
  }
  return toOrdinaryFilterTree(getOrdinaryFilterValues(search, config), config).success;
}

// Filter presence selects its source before flat parsing; an invalid expression remains an error.
export function createListSearchSchema<
  Config extends SearchConfig,
  Pagination extends ListPagination = "offset",
>(config: Config, options: ListSearchOptions<Pagination> = {}) {
  const pagination = options.pagination ?? "offset";
  const common = z.object({
    page:
      pagination === "offset"
        ? z.int().min(1).optional().catch(undefined)
        : z.never().optional().catch(undefined),
    after:
      pagination === "cursor"
        ? z.string().optional().catch(undefined)
        : z.never().optional().catch(undefined),
    before:
      pagination === "cursor"
        ? z.string().optional().catch(undefined)
        : z.never().optional().catch(undefined),
    pageSize: z
      .union(PAGE_SIZE_OPTIONS.map((value) => z.literal(value)))
      .optional()
      .catch(undefined),
    sort: z
      .enum([...config.sort, ...config.sort.map((key) => `-${key}`)])
      .optional()
      .catch(undefined),
    q: z.string().trim().max(KEYWORD_MAX_LENGTH).optional().catch(undefined),
    filter: createCalendarFilterTreeSchema<Config["filters"]>(config.filters).optional(),
  });
  return z.transform((raw: unknown, context) => {
    const input = typeof raw === "object" && raw !== null ? raw : {};
    const parsed = common.safeParse(input);
    if (!parsed.success) {
      parsed.error.issues.forEach((issue) => context.addIssue({ ...issue }));
      return z.NEVER;
    }
    if (parsed.data.after !== undefined && parsed.data.before !== undefined) {
      context.addIssue({ code: "custom", path: ["before"], message: "Use either after or before" });
      return z.NEVER;
    }
    const search: Record<string, unknown> = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined),
    );
    if (search.page === 1) {
      delete search.page;
    }
    if (search.pageSize === (config.defaultPageSize ?? DEFAULT_PAGE_SIZE)) {
      delete search.pageSize;
    }
    if (!search.q) {
      delete search.q;
    }
    if (!Object.hasOwn(input, "filter") || Reflect.get(input, "filter") === undefined) {
      for (const [key, field] of Object.entries(config.filters)) {
        if (field.type === VALUE_TYPES.DATE_TIME) {
          for (const bound of ["from", "to"]) {
            const value = z.iso.date().safeParse(Reflect.get(input, `${key}.${bound}`));
            if (value.success) {
              search[`${key}.${bound}`] = value.data;
            }
          }
          const bounds = {
            [`${key}.from`]: search[`${key}.from`],
            [`${key}.to`]: search[`${key}.to`],
          };
          if (!toOrdinaryFilterTree(getOrdinaryFilterValues(bounds, config), config).success) {
            delete search[`${key}.from`];
            delete search[`${key}.to`];
          }
        } else {
          const value = Reflect.get(input, key);
          const result = getOrdinaryValueSchema(field).safeParse(
            isMembershipField(field) && value !== undefined && !Array.isArray(value)
              ? [value]
              : value,
          );
          if (result.success) {
            search[key] =
              Array.isArray(result.data) && result.data.length === 1 ? result.data[0] : result.data;
          }
        }
      }
    }
    if (!hasListSearchShape<Config, Pagination>(search, config, pagination)) {
      context.addIssue({ code: "custom", message: "Invalid list search" });
      return z.NEVER;
    }
    return search;
  });
}
