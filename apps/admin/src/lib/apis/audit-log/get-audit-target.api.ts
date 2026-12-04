import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { GetAuditTargetInput } from "@tenon/contracts";
import { getAuditTargetOutputSchema } from "@tenon/contracts";

// The user or role a scoped operation log names, validated before it reaches the cache.
function getAuditTargetQueryOptions(input: GetAuditTargetInput) {
  const original = orpcQuery.auditLog.getTarget.queryOptions({ input });
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      getAuditTargetOutputSchema.parse(await original.queryFn(context)),
  });
}

export function useGetAuditTarget(input: GetAuditTargetInput) {
  return useQuery(getAuditTargetQueryOptions(input));
}

// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearAuditTargetCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.auditLog.getTarget.key() });
}
