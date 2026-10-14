import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { listSessionsOutputSchema } from "@tenon/contracts/schemas";

// Preserve the generated key/full context; the cache holds only the validated safe session fields.
export function getAccountSessionsQueryOptions() {
  const original = orpcQuery.account.listSessions.queryOptions();
  return queryOptions({
    queryKey: original.queryKey,
    staleTime: 0,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      listSessionsOutputSchema.parse(await original.queryFn(context)),
  });
}

// Authentication removal discards the previous account's device snapshot.
export function clearAccountSessionsCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.account.listSessions.key() });
}

// Password rotation changes the current device and signs the others out, so the old list is never
// shown again: resetting cancels reads sent with the old cookie, observers reread from an empty list
// and unobserved copies are dropped.
export function resetAccountSessions(queryClient: QueryClient) {
  return queryClient.resetQueries({ queryKey: orpcQuery.account.listSessions.key() });
}

// Confirmed device writes refresh this family's observers without changing their page or account owner.
export function invalidateAccountSessions(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.account.listSessions.key() });
}

export function useGetSessions() {
  return useQuery(getAccountSessionsQueryOptions());
}
