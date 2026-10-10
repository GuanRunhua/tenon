import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { roleSearchConfig } from "@tenon/contracts";
type Input = z.input<typeof roleSearchConfig.offsetInput>;
type Page = z.output<typeof roleSearchConfig.offsetOutput>;
// Role RPC is offset-only; validate before key construction and before exposing rows.
export function getRoleListQueryOptions(input: Input) {
  const original = orpcQuery.role.list.queryOptions({
    input: roleSearchConfig.offsetInput.parse(input),
  });
  const queryFn = async (context: Parameters<typeof original.queryFn>[0]) =>
    roleSearchConfig.offsetOutput.parse(await original.queryFn(context));
  return {
    ...queryOptions<Page, TenonClientError, Page, typeof original.queryKey>({
      queryKey: original.queryKey,
      queryFn,
      placeholderData: keepPreviousData,
      staleTime: 1000,
    }),
    queryFn,
  };
}
// Private reads belong to the signed-in account and are removed at its authentication boundary.
export function clearRoleListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.role.list.key() });
}
// Offset correction retains the native observer's signal and effective-page cache ownership.
export function useGetRoleList(input: Input) {
  return usePaginatedQuery(getRoleListQueryOptions, input);
}
// Every related mutation refreshes all role catalog and membership addresses.
export function invalidateRoleLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.role.list.key() });
}
