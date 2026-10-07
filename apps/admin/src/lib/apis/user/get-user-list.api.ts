import { keepPreviousData } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { userListDefinition } from "@tenon/contracts";
type UserListInput = z.input<typeof userListDefinition.input>;

// All request and cache keys use normalized contract inputs and remain owned by this procedure.
export function getUserListQueryOptions(input: UserListInput) {
  return orpcQuery.user.list.queryOptions({
    input: userListDefinition.input.parse(input),
    placeholderData: keepPreviousData,
    staleTime: 1_000,
  });
}

// Authentication owns cache retirement; public and unrelated procedure caches stay available.
export function clearUserListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.user.list.key() });
}

// Shared completion seeds effective pagination; Query retains only the current address's native data.
export function useGetUserList(input: UserListInput) {
  return usePaginatedQuery(getUserListQueryOptions, input);
}

// Refresh every list address after a management result, retaining each current filter and page.
export function invalidateUserLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.user.list.key() });
}
