import { deepEqual } from "@tanstack/react-router";
import type { z } from "zod";

import type { ListSearchOptions } from "#/routes/_app/-types/list-search.types.ts";
import { DEFAULT_PAGE_SIZE } from "@tenon/contracts";
import type { ListPagination, SearchConfig, offsetPaginationSchema } from "@tenon/contracts";

import { createListSearchSchema, getListOwnedKeys } from "./list-search.util.ts";

// Cycle an explicit override independently of the configured effective default.
export function getNextSort<const Field extends string>(
  sort: string | undefined,
  field: Field,
): Field | `-${Field}` | undefined {
  if (sort === field) {
    return `-${field}`;
  }
  if (sort === `-${field}`) {
    return undefined;
  }
  return field;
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

// Only a successful current offset response may replace the owned pagination slice.
export function getPaginationCorrection<Config extends SearchConfig>(
  search: unknown,
  pagination: z.output<typeof offsetPaginationSchema>,
  config: Config,
  {
    isPlaceholderData,
    isSuccess,
    currentSearch,
  }: { isPlaceholderData: boolean; isSuccess: boolean; currentSearch: unknown },
) {
  if (isPlaceholderData || !isSuccess) {
    return undefined;
  }
  const schema = createListSearchSchema(config);
  const parsed = schema.parse(search);
  if (!deepEqual(schema.parse(currentSearch), parsed)) {
    return undefined;
  }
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
