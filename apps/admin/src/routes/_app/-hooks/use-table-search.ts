import { deepEqual, useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";

import type { OrdinaryFilterValues } from "#/routes/_app/-types/list-search.types.ts";
import { toListInput } from "#/routes/_app/-utils/list-input.util.ts";
import {
  changeListSearch,
  clearListFilters,
  getListSearchCorrection,
  getPaginationCorrection,
  replaceListSearch,
} from "#/routes/_app/-utils/list-navigation.util.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import {
  getOrdinaryFilterValues,
  toFlatFilterValues,
  toOrdinaryFilterTree,
} from "#/routes/_app/-utils/ordinary-filter.util.ts";
import type {
  SearchConfig,
  ListPagination,
  FilterTree,
  offsetPaginationSchema,
} from "@tenon/contracts";

export type TableSearchController<
  Definition extends SearchConfig,
  Pagination extends ListPagination = "offset",
> = ReturnType<typeof useTableSearchController<Definition, Pagination>>;

export function useTableSearch<Definition extends SearchConfig>(
  definition: Definition,
  options?: { syncToUrl?: boolean; pagination?: "offset" },
): TableSearchController<Definition, "offset">;
export function useTableSearch<Definition extends SearchConfig>(
  definition: Definition,
  options: { syncToUrl?: boolean; pagination: "cursor" },
): TableSearchController<Definition, "cursor">;
export function useTableSearch<Definition extends SearchConfig, Pagination extends ListPagination>(
  definition: Definition,
  options: { syncToUrl?: boolean; pagination: Pagination },
): TableSearchController<Definition, Pagination>;
// Caller selection is fixed for this controller; the omitted mode preserves offset behavior.
export function useTableSearch<Definition extends SearchConfig>(
  definition: Definition,
  {
    syncToUrl = true,
    pagination = "offset",
  }: { syncToUrl?: boolean; pagination?: ListPagination } = {},
):
  | TableSearchController<Definition, "offset">
  | TableSearchController<Definition, "cursor">
  | TableSearchController<Definition, ListPagination> {
  return useTableSearchController(definition, pagination, syncToUrl);
}

// The rendering route owns URL state; memory mode owns only this mounted controller's state.
function useTableSearchController<
  Definition extends SearchConfig,
  Pagination extends ListPagination,
>(definition: Definition, pagination: Pagination, syncToUrl: boolean) {
  const owner = useMatch({ strict: false });
  const router = useRouter();
  const rawHref = useRouterState({
    select: (state) => (syncToUrl ? state.location.href : undefined),
  });
  const schema = useMemo(
    () => createListSearchSchema<Definition, Pagination>(definition, { pagination }),
    [definition, pagination],
  );
  type Search = z.output<typeof schema>;
  const [localSearch, setLocalSearch] = useState(() => schema.parse({}));
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const search = useMemo(
    () => (syncToUrl ? schema.parse(owner.search) : localSearch),
    [syncToUrl, schema, owner.search, localSearch],
  );
  const input = useMemo(
    () => toListInput(search, definition, { pagination }),
    [search, definition, pagination],
  );

  // History can advance before an old match finishes; a changed parent parameter is a different owner.
  const getCurrentLocation = useCallback(() => {
    if (!isMounted.current) {
      return undefined;
    }
    const location = router.parseLocation(router.history.location);
    const ownsLocation = router
      .matchRoutes(location)
      .some((match) => match.routeId === owner.routeId && match.pathname === owner.pathname);
    return ownsLocation ? location : undefined;
  }, [router, owner.routeId, owner.pathname]);

  // Resolve against the concrete current path so a parent's controls never leave its active child.
  const navigate = useCallback(
    (next: Record<string, unknown>, replace: boolean) =>
      router.navigate({
        to: ".",
        unsafeRelative: "path",
        search: next,
        hash: true,
        state: true,
        replace,
        resetScroll: false,
      }),
    [router],
  );

  useEffect(() => {
    if (!syncToUrl) {
      return;
    }
    const location = getCurrentLocation();
    if (!location) {
      return;
    }
    const correction = getListSearchCorrection(location.search, definition, { pagination });
    if (correction) {
      void navigate(correction, true);
    }
  }, [syncToUrl, rawHref, definition, pagination, getCurrentLocation, navigate]);

  // Both modes apply against current state, including multiple updates queued before the next render.
  function updateSearch(update: (current: Search) => Search | undefined, replace: boolean) {
    if (!isMounted.current) {
      return;
    }
    if (!syncToUrl) {
      setLocalSearch((current) => {
        const next = update(current);
        return next === undefined || deepEqual(current, next, false, true) ? current : next;
      });
      return;
    }
    const location = getCurrentLocation();
    if (!location) {
      return;
    }
    const next = update(schema.parse(location.search));
    if (!next) {
      return;
    }
    const merged = replaceListSearch(location.search, next, definition, { pagination });
    if (!deepEqual(location.search, merged, false, true)) {
      return navigate(merged, replace);
    }
  }

  // Typed text replaces its history entry; all discrete controls push unless explicitly overridden.
  function setSearch(patch: Partial<Search>, options: { replace?: boolean } = {}) {
    schema.parse(patch);
    return updateSearch(
      (current) => schema.parse(changeListSearch(current, patch, pagination)),
      options.replace ?? Object.hasOwn(patch, "q"),
    );
  }

  // Full replacement still owns only the list slice, retaining unrelated route state.
  function replaceSearch(next: Search, options: { replace?: boolean } = {}) {
    return updateSearch(() => schema.parse(next), options.replace ?? false);
  }

  // Clearing result-set filters keeps independent sorting and page-size choices.
  function clearFilters() {
    return updateSearch((current) => clearListFilters(current, definition, { pagination }), false);
  }

  // Source replacement retains independent keyword/sort/size and always resets the position.
  function setFilterValues(values: OrdinaryFilterValues<Definition>) {
    const result = toOrdinaryFilterTree(values, definition);
    if (!result.success) {
      throw result.error;
    }
    return updateSearch(
      (current) =>
        schema.parse({
          q: current.q,
          sort: current.sort,
          pageSize: current.pageSize,
          ...toFlatFilterValues(values, definition),
        }),
      false,
    );
  }
  function setFilter(filter: FilterTree<Definition["filters"]> | undefined) {
    schema.parse({ filter });
    return updateSearch(
      (current) =>
        schema.parse({ q: current.q, sort: current.sort, pageSize: current.pageSize, filter }),
      false,
    );
  }

  // A response may correct only its complete normalized request, in either state mode.
  function correctPagination(
    effectivePagination: z.output<typeof offsetPaginationSchema>,
    requestedInput: typeof input,
  ) {
    return updateSearch((current) => {
      if (
        pagination !== "offset" ||
        !deepEqual(toListInput(current, definition, { pagination }), requestedInput)
      ) {
        return undefined;
      }
      return getPaginationCorrection(current, effectivePagination, definition, {
        currentSearch: current,
        isSuccess: true,
        isPlaceholderData: false,
      });
    }, true);
  }

  return {
    definition,
    pagination,
    syncToUrl,
    search,
    input,
    setSearch,
    replaceSearch,
    clearFilters,
    setFilter,
    setFilterValues,
    filterValues: getOrdinaryFilterValues(search, definition),
    correctPagination,
  };
}
