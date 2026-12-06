import { queryOptions, useQuery } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { getTwoFactorStatusOutputSchema } from "@tenon/contracts/schemas";

// Only the protected safe status DTO enters Query; secrets remain native dialog results.
export function getTwoFactorStatusQueryOptions() {
  const original = orpcQuery.account.getTwoFactorStatus.queryOptions();
  return queryOptions({
    ...original,
    queryFn: async (context: Parameters<typeof original.queryFn>[0]) =>
      getTwoFactorStatusOutputSchema.parse(await original.queryFn(context)),
  });
}

export function useGetTwoFactorStatus() {
  return useQuery(getTwoFactorStatusQueryOptions());
}

// Recheck Query's live read state after asynchronous form validation, before starting a write.
export function getTwoFactorStatusState(queryClient: QueryClient) {
  return queryClient.getQueryState(getTwoFactorStatusQueryOptions().queryKey);
}

// A verified native write refreshes status after its acknowledgement, without repeating the write.
export function invalidateTwoFactorStatus(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: orpcQuery.account.getTwoFactorStatus.key() });
}

export function clearTwoFactorStatusCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.account.getTwoFactorStatus.key() });
}
