import type { QueryClient } from "@tanstack/react-query";
import { useQuery } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

// Query owns provider availability for sign-in, welcome email and password reset email controls.
export function useGetSignInOptions() {
  return useQuery(orpcQuery.account.getSignInOptions.queryOptions());
}

// Provider availability can change while a create/reset form remains open.
export function invalidateSignInOptions(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.account.getSignInOptions.key() });
}
