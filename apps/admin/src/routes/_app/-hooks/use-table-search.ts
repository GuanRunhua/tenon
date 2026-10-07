import { deepEqual, useMatch, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { z } from "zod";

import { toListInput } from "#/routes/_app/-utils/list-input.util.ts";
import {
  changeListSearch,
  clearListFilters,
  getListSearchCorrection,
  getPaginationCorrection,
  replaceListSearch,
} from "#/routes/_app/-utils/list-navigation.util.ts";
import { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import type { ListDefinition, LIST_PAGINATION, offsetPaginationSchema } from "@tenon/contracts";

type OffsetListDefinition = ListDefinition & {
  pagination: typeof LIST_PAGINATION.OFFSET;
  item: z.ZodType<{ id: string }>;
};

// The rendering route owns URL state; memory mode owns only this mounted controller's state.
export function useTableSearch<Definition extends OffsetListDefinition>(
  definition: Definition,
  { syncToUrl = true }: { syncToUrl?: boolean } = {},
) {
  const owner = useMatch({ strict: false });
  const router = useRouter();
  const rawHref = useRouterState({
    select: (state) => (syncToUrl ? state.location.href : undefined),
  });
  const schema = useMemo(() => createListSearchSchema(definition), [definition]);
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
  const input = useMemo(() => toListInput(search, definition), [search, definition]);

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
    const correction = getListSearchCorrection(location.search, definition);
    if (correction) {
      void navigate(correction, true);
    }
  }, [syncToUrl, rawHref, definition, getCurrentLocation, navigate]);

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
    const merged = replaceListSearch(location.search, next, definition);
    if (!deepEqual(location.search, merged, false, true)) {
      return navigate(merged, replace);
    }
  }

  // Typed text replaces its history entry; all discrete controls push unless explicitly overridden.
  function setSearch(patch: Partial<Search>, options: { replace?: boolean } = {}) {
    return updateSearch(
      (current) => schema.parse(changeListSearch(current, patch)),
      options.replace ?? Object.hasOwn(patch, "q"),
    );
  }

  // Full replacement still owns only the list slice, retaining unrelated route state.
  function replaceSearch(next: Search, options: { replace?: boolean } = {}) {
    return updateSearch(() => schema.parse(next), options.replace ?? false);
  }

  // Clearing result-set filters keeps independent sorting and page-size choices.
  function clearFilters() {
    return updateSearch((current) => clearListFilters(current, definition), false);
  }

  // A response may correct only its complete normalized request, in either state mode.
  function correctPagination(
    pagination: z.output<typeof offsetPaginationSchema>,
    requestedInput: z.output<Definition["input"]>,
  ) {
    return updateSearch((current) => {
      if (!deepEqual(toListInput(current, definition), requestedInput)) {
        return undefined;
      }
      return getPaginationCorrection(current, pagination, definition, {
        currentSearch: current,
        isSuccess: true,
        isPlaceholderData: false,
      });
    }, true);
  }

  return {
    definition,
    syncToUrl,
    search,
    input,
    setSearch,
    replaceSearch,
    clearFilters,
    correctPagination,
  };
}
