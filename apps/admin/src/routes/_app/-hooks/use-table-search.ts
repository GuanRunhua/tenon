import type { QueryKey } from "@tanstack/react-query";
import { deepEqual, useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { z } from "zod";

import { getEffectivePagination, usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import type { OrdinaryFilterValues } from "#/routes/_app/-types/list-search.types.ts";
import type { ListScope, TableConfig } from "#/routes/_app/-types/table-config.types.ts";
import { toListInput } from "#/routes/_app/-utils/list-input.util.ts";
import {
  changeListSearch,
  clearListFilters,
  getListSearchCorrection,
  getPaginationCorrection,
  replaceListSearch,
} from "#/routes/_app/-utils/list-navigation.util.ts";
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

// The controller's shape depends only on the binding's search config and pagination mode.
export type TableSearchController<
  Binding extends Pick<TableConfig, "searchConfig" | "pagination">,
> = ReturnType<typeof useTableSearch<Binding["searchConfig"], Binding["pagination"], QueryKey>>;

// The rendering route owns URL state; memory mode owns only this mounted controller's state. The
// controller also reads the list and moves an offset position to the page its fresh response names.
export function useTableSearch<
  Definition extends SearchConfig,
  Pagination extends ListPagination,
  Key extends QueryKey,
>(
  binding: TableConfig<Definition, Pagination, Key>,
  {
    syncToUrl = true,
    scope,
  }: { syncToUrl?: boolean; scope?: ListScope<Definition, Pagination> } = {},
) {
  const { searchConfig: definition, pagination, searchSchema: schema } = binding;
  const owner = useMatch({ strict: false });
  const router = useRouter();
  const rawHref = useRouterState({
    select: (state) => (syncToUrl ? state.location.href : undefined),
  });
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
  // Scopes join the request after the list-owned input, so they never enter search state.
  // Object.assign keeps the generic input type, which object spread syntax cannot take.
  const request = Object.assign({}, input, scope);
  const query = usePaginatedQuery(binding.queryOptions, request);
  const effectivePagination = getEffectivePagination(binding.queryOptions, request, query);

  // History can advance before an old match finishes; a changed parent parameter is a different owner.
  const getCurrentLocation = useCallback(() => {
    if (!isMounted.current) {
      return undefined;
    }
    const location = router.parseLocation(router.history.location);
    const ownsLocation = router
      .matchRoutes(location.pathname, location.search)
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

  // The raw location can move ahead of the rendered match, so URL updates read it rather than search.
  function updateUrlSearch(update: (current: Search) => Search | undefined, replace: boolean) {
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
    return updateUrlSearch(update, replace);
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

  // Memory state is this render's request, so it adopts a judged position while rendering and the
  // next render reads the seeded effective key. A position the search schema cannot hold, such as
  // an unlisted page size, leaves the state unchanged rather than re-rendering without end.
  if (!syncToUrl && effectivePagination) {
    const corrected = getPaginationCorrection(localSearch, effectivePagination, definition);
    if (corrected && !deepEqual(localSearch, corrected, false, true)) {
      setLocalSearch(corrected);
    }
  }
  // The URL may already hold a newer search than this render, so the write waits for commit and
  // replaces the position only while the current location still requests the judged response.
  const correctUrlPagination = useEffectEvent(
    (effective: z.output<typeof offsetPaginationSchema>) =>
      void updateUrlSearch(
        (current) =>
          deepEqual(toListInput(current, definition, { pagination }), input)
            ? getPaginationCorrection(current, effective, definition)
            : undefined,
        true,
      ),
  );
  useEffect(() => {
    if (syncToUrl && effectivePagination) {
      correctUrlPagination(effectivePagination);
    }
  }, [syncToUrl, effectivePagination]);

  return {
    definition,
    pagination,
    syncToUrl,
    searchSchema: schema,
    search,
    input,
    query,
    setSearch,
    replaceSearch,
    clearFilters,
    setFilter,
    setFilterValues,
    filterValues: getOrdinaryFilterValues(search, definition),
  };
}
