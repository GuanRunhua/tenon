import { infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { listSecurityActivityOutputSchema } from "@tenon/contracts/schemas";

// Preserve the SDK's signal and cursor types; no observer refetch should reload accumulated pages.
export function getSecurityActivityQueryOptions() {
  const original = orpcQuery.account.listSecurityActivity.infiniteOptions<string | undefined>({
    input: (after) => ({ after }),
    initialPageParam: undefined,
    getNextPageParam: (page) =>
      page.pagination.hasNextPage ? (page.pagination.endCursor ?? undefined) : undefined,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return infiniteQueryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      listSecurityActivityOutputSchema.parse(await original.queryFn(context)),
  });
}
export function useGetSecurityActivity() {
  return useInfiniteQuery(getSecurityActivityQueryOptions());
}

// Native one-page refresh retains successful pages through an error and replaces them on success.
export async function refreshSecurityActivity(queryClient: QueryClient) {
  const options = getSecurityActivityQueryOptions();
  await queryClient.cancelQueries({ queryKey: options.queryKey, exact: true });
  return queryClient.infiniteQuery({ ...options, pages: 1, staleTime: 0 });
}
// Read failure stays in Query and must never refail an acknowledged security write.
export function refreshActiveSecurityActivity(queryClient: QueryClient) {
  if (
    queryClient
      .getQueryCache()
      .find({ queryKey: getSecurityActivityQueryOptions().queryKey, exact: true, type: "active" })
  ) {
    void refreshSecurityActivity(queryClient).catch(() => undefined);
  }
}
// Drop private pages and cancel their consumed signal at authentication transitions.
export function clearSecurityActivityCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.account.listSecurityActivity.key() });
}
