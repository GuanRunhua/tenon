import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { listSessionsOutputSchema } from "@tenon/contracts/schemas";
import { TenonCommunicationException } from "@tenon/exceptions";

const SESSION_CACHE_GENERATIONS = new WeakMap<QueryClient, object>();

// A device-read generation can retire during password rotation while account, tabs and appearance stay mounted.
export function getAccountSessionsCacheIdentity(queryClient: QueryClient) {
  let identity = SESSION_CACHE_GENERATIONS.get(queryClient);
  if (!identity) {
    identity = {};
    SESSION_CACHE_GENERATIONS.set(queryClient, identity);
  }
  return identity;
}

// Preserve the generated key/full context and reject retired replies before global auth recovery sees them.
// Account removal rotates this generation first, so it alone retires replies from any older owner.
export function getAccountSessionsQueryOptions() {
  const original = orpcQuery.account.listSessions.queryOptions();
  return queryOptions({
    queryKey: original.queryKey,
    staleTime: 0,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) => {
      const generation = getAccountSessionsCacheIdentity(context.client);
      const isCurrent = () =>
        !context.signal.aborted && generation === getAccountSessionsCacheIdentity(context.client);
      try {
        const response = await original.queryFn(context);
        if (!isCurrent()) {
          throw new TenonCommunicationException("cancelled");
        }
        return listSessionsOutputSchema.parse(response);
      } catch (error) {
        if (!isCurrent()) {
          throw new TenonCommunicationException("cancelled", { cause: error });
        }
        throw error;
      }
    },
  });
}

// Auth removal and successful password rotation discard old UUID/isCurrent snapshots and outstanding reads.
export function clearAccountSessionsCache(queryClient: QueryClient) {
  SESSION_CACHE_GENERATIONS.set(queryClient, {});
  queryClient.removeQueries({ queryKey: orpcQuery.account.listSessions.key() });
}

// Confirmed device writes refresh this family's observers without changing their page or account owner.
export function invalidateAccountSessions(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.account.listSessions.key() });
}

export function useGetSessions() {
  return useQuery(getAccountSessionsQueryOptions());
}
