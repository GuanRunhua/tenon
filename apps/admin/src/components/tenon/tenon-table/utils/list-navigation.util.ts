import { deepEqual } from "@tanstack/react-router";
import type { z } from "zod";

import { DEFAULT_PAGE_SIZE } from "@tenon/contracts";
import type { ListPagination, SearchConfig, offsetPaginationSchema } from "@tenon/contracts";

import type { ListSearchOptions } from "../types/list-search.types.ts";
import { createListSearchSchema, getListOwnedKeys } from "./list-search.util.ts";

// Cycle the shown order ascending, descending, then back to the default, skipping a step that would
// keep the shown order; the default itself has no URL parameter.
export function getNextSort<const Field extends string>(
  sort: string | undefined,
  field: Field,
  defaultSort: string,
): Field | `-${Field}` | undefined {
  const effectiveSort = sort ?? defaultSort;
  if (effectiveSort === field) {
    return defaultSort === `-${field}` ? undefined : `-${field}`;
  }
  if (effectiveSort === `-${field}` && defaultSort !== `-${field}`) {
    return undefined;
  }
  return defaultSort === field ? undefined : field;
}

// Query edits reset all positions; cursor travel replaces the opposite anchor.
export function changeListSearch<Search extends { page?: number; after?: string; before?: string }>(
  search: Search,
  patch: Partial<Search>,
  pagination: ListPagination = "offset",
) {
  const next = { ...search, ...patch };
  if (Object.keys(patch).some((key) => !["page", "after", "before"].includes(key))) {
    delete next.page;
    delete next.after;
    delete next.before;
  } else if (pagination === "cursor") {
    delete next.page;
    if (Object.hasOwn(patch, "after")) {
      delete next.before;
    }
    if (Object.hasOwn(patch, "before")) {
      delete next.after;
    }
  }
  return next;
}

// Global filtered-empty recovery retains independent size/sort choices.
export function clearListFilters<
  Config extends SearchConfig,
  Pagination extends ListPagination = "offset",
>(search: unknown, config: Config, options: ListSearchOptions<Pagination> = {}) {
  const schema = createListSearchSchema(config, options);
  const parsed = schema.parse(search);
  return schema.parse({ sort: parsed.sort, pageSize: parsed.pageSize });
}

// A judged offset response replaces the owned pagination slice; the caller confirms its search is
// still the one that was requested.
export function getPaginationCorrection<Config extends SearchConfig>(
  search: unknown,
  pagination: z.output<typeof offsetPaginationSchema>,
  config: Config,
) {
  const schema = createListSearchSchema(config);
  const parsed = schema.parse(search);
  if (
    (parsed.page ?? 1) === pagination.page &&
    (parsed.pageSize ?? config.defaultPageSize ?? DEFAULT_PAGE_SIZE) === pagination.pageSize
  ) {
    return undefined;
  }
  return schema.parse({ ...parsed, page: pagination.page, pageSize: pagination.pageSize });
}

// Remove the old owned slice first so clears, source changes and defaults cannot revive values.
export function replaceListSearch<
  Config extends SearchConfig,
  Pagination extends ListPagination = "offset",
>(
  rawSearch: Record<string, unknown>,
  nextSearch: unknown,
  config: Config,
  options: ListSearchOptions<Pagination> = {},
) {
  const keys = getListOwnedKeys(config);
  return {
    ...Object.fromEntries(Object.entries(rawSearch).filter(([key]) => !keys.has(key))),
    ...createListSearchSchema(config, options).parse(nextSearch),
  };
}

// Correct the current raw location, never an older rendered match or foreign key order.
export function getListSearchCorrection<
  Config extends SearchConfig,
  Pagination extends ListPagination = "offset",
>(rawSearch: Record<string, unknown>, config: Config, options: ListSearchOptions<Pagination> = {}) {
  const normalized = replaceListSearch(rawSearch, rawSearch, config, options);
  return deepEqual(rawSearch, normalized, false, true) ? undefined : normalized;
}
