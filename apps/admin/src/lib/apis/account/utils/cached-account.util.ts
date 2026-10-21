import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

// Session-sensitive readers share the SDK's actual typed key without importing auth cleanup APIs.
export function getCachedAccount(queryClient: QueryClient) {
  return queryClient.getQueryData(orpcQuery.account.me.queryKey());
}
