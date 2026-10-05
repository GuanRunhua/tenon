import type { QueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

export function useSignInOptions() {
  return useQuery(orpcQuery.account.signInOptions.queryOptions());
}

// Provider availability can change while a create/reset form remains open.
export function invalidateSignInOptions(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.account.signInOptions.key() });
}
