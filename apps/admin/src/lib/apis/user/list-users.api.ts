import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { z } from "zod";

import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { userListDefinition } from "@tenon/contracts";
type UserListInput = z.input<typeof userListDefinition.input>;
type UserListPage = z.output<typeof userListDefinition.output>;

// All request and cache keys use normalized contract inputs and remain owned by this procedure.
export function getUserListQueryOptions(input: UserListInput) {
  return orpcQuery.user.list.queryOptions({
    input: userListDefinition.input.parse(input),
    placeholderData: keepPreviousData,
    staleTime: 1_000,
  });
}

// Read the last displayed successful address, regardless of unrelated or late cache writes.
export function getCachedUserList(queryClient: QueryClient, input: UserListInput) {
  return queryClient.getQueryData(getUserListQueryOptions(input).queryKey);
}

// A retired or replaced source response cannot repopulate a new authentication session.
export function cacheCorrectedUserListPage(
  queryClient: QueryClient,
  input: UserListInput,
  page: UserListPage,
) {
  const source = userListDefinition.input.parse(input);
  if (getCachedUserList(queryClient, source) !== page) {
    return false;
  }
  const { page: actualPage, pageSize } = page.pagination;
  if (source.page === actualPage && source.pageSize === pageSize) {
    return false;
  }
  const canonical = { ...source, page: actualPage, pageSize };
  queryClient.setQueryData(getUserListQueryOptions(canonical).queryKey, page);
  return true;
}

// Authentication owns cache retirement; public and unrelated procedure caches stay available.
export function clearUserListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.user.list.key() });
}

// Query owns rows; local state remembers only the last successful request address for recovery.
export function useUserList(input: UserListInput) {
  const queryClient = useQueryClient();
  const [previousRequest, setPreviousRequest] = useState<
    { input: UserListInput; key: string } | undefined
  >(undefined);
  const result = useQuery(getUserListQueryOptions(input));
  const inputKey = JSON.stringify(input);
  // A newly displayed success adjusts only this component's address metadata before paint.
  if (result.isSuccess && !result.isPlaceholderData && previousRequest?.key !== inputKey) {
    setPreviousRequest({ input, key: inputKey });
  }
  useEffect(() => {
    if (
      result.isSuccess &&
      !result.isPlaceholderData &&
      !result.isFetching &&
      result.isFetchedAfterMount
    ) {
      cacheCorrectedUserListPage(queryClient, input, result.data);
    }
  }, [
    input,
    inputKey,
    result.data,
    result.isSuccess,
    result.isPlaceholderData,
    result.isFetching,
    result.isFetchedAfterMount,
    queryClient,
  ]);
  const previous = previousRequest
    ? getCachedUserList(queryClient, previousRequest.input)
    : undefined;
  return { ...result, data: result.data ?? previous };
}

// Refresh every list address after a management result, retaining each current filter and page.
export function invalidateUserLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.user.list.key() });
}
