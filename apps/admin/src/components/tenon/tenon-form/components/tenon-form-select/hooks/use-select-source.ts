import { hashKey, useQueries } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type {
  TenonFormSelectOption,
  TenonFormSelectPage,
  TenonFormSelectSource,
} from "../../../types/tenon-form-fields.types.ts";
import { SELECT_SEARCH_DEBOUNCE_MS } from "../constants/tenon-form-select.constants.ts";
import type { SelectList, SelectListStatus } from "../types/tenon-form-select.types.ts";
import { getUniqueOptions } from "../utils/select-option.util.ts";

// The page tokens read after the first page in one opening, for the settled search and source
// that `key` identifies.
type PageChain<PageParam> = { key: string; pageParams: readonly PageParam[] };
const EMPTY_PAGE_CHAIN: PageChain<never> = { key: "", pageParams: [] };

// Reads an async source page by page through the module API's own Query options, so each page
// shares that API's cache, signal and retry policy. A search waits for typing to pause; the menu's
// first opening reads the unsearched first page, and closing returns to it. Rows of an older search
// and placeholder data never show as current, and an inline source that builds the same Query keys
// on every render keeps the same observers.
export function useSelectSource<
  Option extends TenonFormSelectOption<unknown>,
  PageParam,
  QueryFnData,
  QueryError,
  QueryData,
  QueryKeyType extends QueryKey,
>(
  source: TenonFormSelectSource<
    Option,
    PageParam,
    QueryFnData,
    QueryError,
    QueryData,
    QueryKeyType
  >,
  { search, isOpen }: { search: string; isOpen: boolean },
): SelectList<Option> {
  const query = search.trim();
  const [settledQuery, setSettledQuery] = useState("");
  const [chain, setChain] = useState<PageChain<PageParam>>(EMPTY_PAGE_CHAIN);
  // The Query key hash of the page a Retry press read again in this opening, whose progress the
  // menu shows at once rather than after Loading's delay.
  const [retriedPageKey, setRetriedPageKey] = useState<string>();
  // Closing forgets this opening's search, later pages and retried page; the Query cache keeps
  // their data.
  if (
    !isOpen &&
    (settledQuery !== "" || chain !== EMPTY_PAGE_CHAIN || retriedPageKey !== undefined)
  ) {
    setSettledQuery("");
    setChain(EMPTY_PAGE_CHAIN);
    setRetriedPageKey(undefined);
  }
  useEffect(() => {
    if (!isOpen || query === settledQuery) {
      return undefined;
    }
    const timer = setTimeout(() => setSettledQuery(query), SELECT_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [isOpen, query, settledQuery]);
  const firstPage = source.getQueryOptions({ search: settledQuery, pageParam: null });
  // A new settled search or a different source starts again from its first page, also when the
  // search returns to one whose later pages this opening read before.
  const chainKey = hashKey([settledQuery, firstPage.queryKey]);
  if (chain !== EMPTY_PAGE_CHAIN && chain.key !== chainKey) {
    setChain(EMPTY_PAGE_CHAIN);
  }
  const pageParams = chain.key === chainKey ? chain.pageParams : [];
  const pages = [
    firstPage,
    ...pageParams.map((pageParam) => source.getQueryOptions({ search: settledQuery, pageParam })),
  ];
  // A closed menu stops reading but keeps observing its first page, so a request it started is not
  // cancelled; an open menu reads whenever the source itself allows.
  const results = useQueries({
    queries: pages.map((page) => ({ ...page, enabled: isOpen ? page.enabled : false })),
  });
  const pageKeys = pages.map((page) => hashKey(page.queryKey));
  const isWaiting = isOpen && query !== settledQuery;
  // Loaded pages run up to the first page still in flight or failed; later pages wait behind it.
  const loadedPages: TenonFormSelectPage<Option, PageParam>[] = [];
  let unloadedResult: (typeof results)[number] | undefined;
  let unloadedPageKey: string | undefined;
  for (const [index, result] of results.entries()) {
    const data = result.isPlaceholderData ? undefined : result.data;
    if (data === undefined) {
      unloadedResult = result;
      unloadedPageKey = pageKeys[index];
      break;
    }
    loadedPages.push(source.transform(data));
  }
  const options = isWaiting ? [] : getUniqueOptions(loadedPages.flatMap((page) => page.options));
  const lastPage = loadedPages.at(-1);
  // A disabled observer does not present another consumer's shared paused work as its own read.
  const pausedIndex = results.findIndex((result) => result.isEnabled && result.isPaused);
  let status: SelectListStatus | null = null;
  let retry: (() => void) | undefined;
  let isRetrying = false;
  let loadNextPage: (() => void) | undefined;
  if (
    lastPage === undefined &&
    unloadedResult &&
    !unloadedResult.isEnabled &&
    !unloadedResult.isFetching &&
    !unloadedResult.isError
  ) {
    status = "idle";
  } else if (pausedIndex !== -1) {
    status =
      pausedIndex === loadedPages.length && loadedPages.length > 0 ? "paused-more" : "paused";
  } else if (isWaiting) {
    status = "waiting";
  } else if (unloadedResult) {
    const isFirstPage = lastPage === undefined;
    if (unloadedResult.isError && !unloadedResult.isFetching) {
      status = isFirstPage ? "error" : "page-error";
      // Retry reads only the failed page, at once; pressing it again while it runs joins that read.
      const failedResult = unloadedResult;
      const failedPageKey = unloadedPageKey;
      retry = () => {
        setRetriedPageKey(failedPageKey);
        void failedResult.refetch({ cancelRefetch: false });
      };
    } else if (unloadedResult.isEnabled || unloadedResult.isFetching) {
      status = isFirstPage ? "loading" : "loading-more";
      isRetrying = retriedPageKey !== undefined && unloadedPageKey === retriedPageKey;
    }
    // An unenabled later page has nothing to wait for, so the loaded rows stay without a footer.
  } else if (lastPage) {
    const nextPageParam = lastPage.nextPageParam;
    if (nextPageParam === null) {
      if (lastPage.isTruncated) {
        status = "truncated";
      } else {
        status = options.length === 0 ? "empty" : "end";
      }
    } else {
      const nextPageKey = hashKey(
        source.getQueryOptions({ search: settledQuery, pageParam: nextPageParam }).queryKey,
      );
      // A token that leads back to a page this chain already read, compared by its Query key, would
      // loop: it is a source error rather than the end, and retrying cannot repair it.
      if (pageKeys.includes(nextPageKey)) {
        status = "source-error";
      } else if (isOpen) {
        const requestedCount = pageParams.length;
        loadNextPage = () =>
          setChain((previous) => {
            const current = previous.key === chainKey ? previous.pageParams : [];
            // A second trigger before the list re-renders finds this page already requested.
            return current.length === requestedCount
              ? { key: chainKey, pageParams: [...current, nextPageParam] }
              : previous;
          });
      }
    }
  }
  // The rows answer the settled search, never text still waiting for typing to pause.
  return {
    options,
    search: settledQuery,
    status,
    hasSearch: query !== "",
    retry,
    isRetrying,
    loadNextPage,
  };
}
