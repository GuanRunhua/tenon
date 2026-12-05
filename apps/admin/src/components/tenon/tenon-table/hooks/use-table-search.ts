import type { QueryKey } from "@tanstack/react-query";
import { deepEqual, useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import type { MakeRouteMatchUnion } from "@tanstack/react-router";
import {
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { z } from "zod";

import { PageGuardContext } from "#/hooks/use-page-guard.ts";
import { getEffectivePagination, usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { runWithCleanup, runWithCleanupAsync } from "#/lib/utils/cleanup.util.ts";
import {
  issuePageGuardNavigation,
  notifyPageGuardAcceptance,
} from "#/lib/utils/page-guard-navigation.util.ts";
import type {
  SearchConfig,
  ListPagination,
  FilterTree,
  offsetPaginationSchema,
} from "@tenon/contracts";

import type { NormalFilterValues } from "../types/list-search.types.ts";
import type { ListScope, TableConfig } from "../types/table-config.types.ts";
import { toListInput } from "../utils/list-input.util.ts";
import {
  changeListSearch,
  clearListFilters,
  getListSearchCorrection,
  getPaginationCorrection,
  replaceListSearch,
} from "../utils/list-navigation.util.ts";
import {
  getNormalFilterValues,
  toFlatFilterValues,
  toNormalFilterTree,
} from "../utils/normal-filter.util.ts";
import { bindTableIntentController, createTableIntentChannel } from "../utils/table-intent.util.ts";

// The match fields the owning page is identified by. Router types a non-strict selection's
// `routeId` from the absent `from`, as `undefined`, so it stays optional here.
type OwnerMatch = Pick<MakeRouteMatchUnion, "pathname" | "search"> &
  Partial<Pick<MakeRouteMatchUnion, "routeId">>;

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
  // The owning match's identity and search only: its loading status changes on every navigation.
  const ownerRouteId = useMatch({ strict: false, select: (match: OwnerMatch) => match.routeId });
  const ownerPathname = useMatch({ strict: false, select: (match: OwnerMatch) => match.pathname });
  const ownerSearch = useMatch({ strict: false, select: (match: OwnerMatch) => match.search });
  const router = useRouter();
  const pageGuard = useContext(PageGuardContext);
  const subscribeToSeal = useCallback(
    (listener: () => void) => pageGuard?.store.subscribe(listener) ?? (() => {}),
    [pageGuard],
  );
  const readSeal = useCallback(() => pageGuard?.isSealed() ?? false, [pageGuard]);
  const isSealed = useSyncExternalStore(subscribeToSeal, readSeal, readSeal);
  const [intents] = useState(createTableIntentChannel);
  const rawHref = useRouterState({
    select: (state) => (syncToUrl ? state.location.href : undefined),
  });
  type Search = z.output<typeof schema>;
  const [localSearch, setLocalSearch] = useState(() => schema.parse({}));
  const committedLocal = useRef(localSearch);
  useLayoutEffect(() => {
    committedLocal.current = localSearch;
  }, [localSearch]);
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const search = useMemo(
    () => (syncToUrl ? schema.parse(ownerSearch) : localSearch),
    [syncToUrl, schema, ownerSearch, localSearch],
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
      .some((match) => match.routeId === ownerRouteId && match.pathname === ownerPathname);
    return ownsLocation ? location : undefined;
  }, [router, ownerRouteId, ownerPathname]);

  // Resolve against the concrete current path so a parent's controls never leave its active child.
  const navigate = useCallback(
    async (
      next: Record<string, unknown>,
      replace: boolean,
      readOnly = false,
      current: () => boolean = () => true,
    ) => {
      const options = {
        to: ".",
        unsafeRelative: "path",
        search: next,
        hash: true,
        state: true,
        replace,
        resetScroll: false,
      } as const;
      const from = getCurrentLocation();
      if (!from || !current()) {
        return false;
      }
      if (!pageGuard) {
        await router.navigate(options);
        return true;
      }
      const marker = issuePageGuardNavigation(router, {
        fromHref: from.href,
        toHref: router.buildLocation(options).href,
        readOnly,
        isCurrent: () => isMounted.current && current(),
      });
      return runWithCleanupAsync(
        async () => {
          const navigation = router.navigate(options);
          // A denied history operation can leave Router's commit Promise pending. The bridge owns
          // denial; an accepted operation still owns this queue until real native completion.
          const completedWithoutReceipt = navigation.then(() => {
            marker.dispose();
            return false;
          });
          const accepted = await Promise.race([marker.result, completedWithoutReceipt]);
          if (!accepted) {
            return false;
          }
          await navigation;
          return true;
        },
        () => marker.dispose(),
      );
    },
    [router, getCurrentLocation, pageGuard],
  );

  useEffect(() => {
    if (!syncToUrl || isSealed) {
      return;
    }
    const location = getCurrentLocation();
    if (!location) {
      return;
    }
    const correction = getListSearchCorrection(location.search, definition, { pagination });
    if (correction) {
      void navigate(correction, true, true);
    }
  }, [syncToUrl, rawHref, definition, pagination, getCurrentLocation, navigate, isSealed]);

  // The raw location can move ahead of the rendered match, so URL updates read it rather than search.
  function updateUrlSearch(
    update: (current: Search) => Search | undefined,
    replace: boolean,
    readOnly = false,
    current: () => boolean = () => true,
  ) {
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
      return navigate(merged, replace, readOnly, current);
    }
  }

  // Both modes apply against current state, including multiple updates queued before the next render.
  function updateSearch(update: (current: Search) => Search | undefined, replace: boolean) {
    const capture = intents.take();
    const isSameBinding = intents.createBindingCheck();
    const current = () => isMounted.current && isSameBinding() && (capture?.isCurrent() ?? true);
    const selectedOwner = intents.owner();
    if (!current() || pageGuard?.isSealed() || selectedOwner?.read().isPending) {
      capture?.acknowledge(false);
      return;
    }
    // Ordinary memory controllers retain their synchronous functional updater and compose queued calls.
    if (!syncToUrl && !selectedOwner && !intents.hasQueued()) {
      setLocalSearch((before) => {
        const next = update(before);
        return next === undefined || deepEqual(before, next, false, true) ? before : next;
      });
      capture?.acknowledge(true);
      return;
    }
    const run = async () => {
      if (!current() || pageGuard?.isSealed()) {
        capture?.acknowledge(false);
        return;
      }
      if (syncToUrl) {
        const result = await updateUrlSearch(update, replace, false, current);
        if (result === true) {
          intents.markAccepted(selectedOwner);
        }
        capture?.acknowledge(current() && result !== false);
        return;
      }
      const rowOwner = intents.owner();
      if (!rowOwner || !pageGuard) {
        setLocalSearch((before) => {
          const next = update(before);
          return next === undefined || deepEqual(before, next, false, true) ? before : next;
        });
        capture?.acknowledge(true);
        return;
      }
      const next = update(committedLocal.current);
      if (next === undefined || deepEqual(committedLocal.current, next, false, true)) {
        capture?.acknowledge(true);
        return;
      }
      const approval = await pageGuard.prepare(rowOwner);
      if (!approval) {
        capture?.acknowledge(false);
        return;
      }
      runWithCleanup(
        () => {
          if (!current() || intents.owner() !== rowOwner || !pageGuard.isCurrent(approval)) {
            capture?.acknowledge(false);
            return;
          }
          const latestNext = update(committedLocal.current);
          if (
            latestNext === undefined ||
            deepEqual(committedLocal.current, latestNext, false, true)
          ) {
            capture?.acknowledge(true);
            return;
          }
          if (!pageGuard.commit(approval)) {
            capture?.acknowledge(false);
            return;
          }
          intents.markAccepted(rowOwner);
          notifyPageGuardAcceptance([rowOwner]);
          setLocalSearch((before) => {
            const value = update(before);
            return value === undefined || deepEqual(before, value, false, true) ? before : value;
          });
          capture?.acknowledge(true);
        },
        () => pageGuard.finish(approval),
      );
    };
    // Each binding serializes its own accepted functional/current-raw updates, never another table.
    return intents.enqueue(run);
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
  function setFilterValues(values: NormalFilterValues<Definition>) {
    const result = toNormalFilterTree(values, definition);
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
        true,
      ),
  );
  useEffect(() => {
    if (syncToUrl && effectivePagination && !isSealed) {
      correctUrlPagination(effectivePagination);
    }
  }, [syncToUrl, effectivePagination, isSealed]);

  const controller = {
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
    filterValues: getNormalFilterValues(search, definition),
  };
  // TableView keys intents by `setSearch`, which outlives the controller object between renders.
  useLayoutEffect(() => {
    bindTableIntentController(controller, intents);
    bindTableIntentController(setSearch, intents);
  });
  return controller;
}
