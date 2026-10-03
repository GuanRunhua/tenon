import { ORPCError } from "@orpc/client";
import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

// Static cached data is reused until an authentication action removes or replaces it.
export const meQueryOptions = queryOptions({
  ...orpcQuery.account.me.queryOptions(),
  staleTime: "static",
});

export async function loadCurrentAccount(queryClient: QueryClient) {
  return queryClient.query(meQueryOptions).catch((error: unknown) => {
    if (error instanceof ORPCError && error.code === "UNAUTHORIZED") {
      return null;
    }
    throw error;
  });
}

export function getCachedAccount(queryClient: QueryClient) {
  return queryClient.getQueryData(orpcQuery.account.me.queryKey());
}

export function setCachedAccount(
  queryClient: QueryClient,
  account: Awaited<ReturnType<typeof orpcClient.account.me>>,
) {
  queryClient.setQueryData(orpcQuery.account.me.queryKey(), account);
}

export function removeCachedAccount(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.account.me.queryKey() });
}
