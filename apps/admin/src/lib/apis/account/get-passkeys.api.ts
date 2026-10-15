import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { listPasskeysOutputSchema } from "@tenon/contracts/schemas";

// The cache holds only each own passkey's validated id, name and creation time.
export function getPasskeysQueryOptions() {
  const original = orpcQuery.account.listPasskeys.queryOptions();
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      listPasskeysOutputSchema.parse(await original.queryFn(context)),
  });
}

export function useGetPasskeys() {
  return useQuery(getPasskeysQueryOptions());
}

// Confirmed passkey writes reread the list; a failed read never fails the write.
export function invalidatePasskeys(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.account.listPasskeys.key() });
}

// Authentication transitions drop the previous account's passkeys.
export function clearPasskeysCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.account.listPasskeys.key() });
}
