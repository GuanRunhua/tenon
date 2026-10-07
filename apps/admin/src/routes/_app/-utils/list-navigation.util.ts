import { deepEqual } from "@tanstack/react-router";
import type { z } from "zod";

import { DEFAULT_PAGE_SIZE } from "@tenon/contracts";
import type { ListDefinition, offsetPaginationSchema } from "@tenon/contracts";

import { createListSearchSchema } from "./list-search.util.ts";

// An explicit override cycles independently of the declaration's effective default sort.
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

// Pagination alone retains the page; any query or page-size change returns to the first page.
export function changeListSearch<Search extends { page?: number }>(
  search: Search,
  patch: Partial<Search>,
) {
  const next = { ...search, ...patch };
  if (Object.keys(patch).some((key) => key !== "page")) {
    delete next.page;
  }
  return next;
}

// Clearing a result-set filter preserves the chosen size and independent sorting.
export function clearListFilters<Definition extends ListDefinition>(
  search: unknown,
  definition: Definition,
) {
  const parsed = createListSearchSchema(definition).parse(search);
  const filterKeys = new Set(["page", "q", "filter", ...Object.keys(definition.quickFilters)]);
  return createListSearchSchema(definition).parse(
    Object.fromEntries(Object.entries(parsed).filter(([key]) => !filterKeys.has(key))),
  );
}

// Placeholder and failed responses belong to an earlier query and must never roll back its URL.
export function getPaginationCorrection<Definition extends ListDefinition>(
  search: unknown,
  pagination: z.output<typeof offsetPaginationSchema>,
  definition: Definition,
  {
    isPlaceholderData,
    isSuccess,
    currentSearch,
  }: { isPlaceholderData: boolean; isSuccess: boolean; currentSearch: unknown },
) {
  if (isPlaceholderData || !isSuccess) {
    return undefined;
  }
  const parsed = createListSearchSchema(definition).parse(search);
  if (
    JSON.stringify(createListSearchSchema(definition).parse(currentSearch)) !==
    JSON.stringify(parsed)
  ) {
    return undefined;
  }
  if (
    (parsed.page ?? 1) === pagination.page &&
    (parsed.pageSize ?? definition.defaultPageSize ?? DEFAULT_PAGE_SIZE) === pagination.pageSize
  ) {
    return undefined;
  }
  return createListSearchSchema(definition).parse({
    ...parsed,
    page: pagination.page,
    pageSize: pagination.pageSize,
  });
}

// Remove the previous owned slice before merging so clears/defaults cannot revive old values.
export function replaceListSearch<Definition extends ListDefinition>(
  rawSearch: Record<string, unknown>,
  nextSearch: unknown,
  definition: Definition,
) {
  const ownedKeys = new Set([
    "page",
    "pageSize",
    "sort",
    "q",
    "filter",
    ...Object.keys(definition.quickFilters),
  ]);
  return {
    ...Object.fromEntries(Object.entries(rawSearch).filter(([key]) => !ownedKeys.has(key))),
    ...createListSearchSchema(definition).parse(nextSearch),
  };
}

// Normalize only list-owned raw values; foreign fields and object key order never require correction.
export function getListSearchCorrection<Definition extends ListDefinition>(
  rawSearch: Record<string, unknown>,
  definition: Definition,
) {
  const normalized = replaceListSearch(rawSearch, rawSearch, definition);
  return deepEqual(rawSearch, normalized, false, true) ? undefined : normalized;
}
