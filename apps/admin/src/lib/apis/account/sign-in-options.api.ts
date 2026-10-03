import { useQuery } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";

export function useSignInOptions() {
  return useQuery(orpcQuery.account.signInOptions.queryOptions());
}
