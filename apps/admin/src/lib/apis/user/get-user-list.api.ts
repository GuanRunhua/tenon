import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient, UseQueryResult } from "@tanstack/react-query";
import type { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { userSearchConfig } from "@tenon/contracts";

type OffsetInput = z.input<typeof userSearchConfig.offsetInput>;
type CursorInput = z.input<typeof userSearchConfig.cursorInput>;
type UserListInput = z.input<typeof userSearchConfig.input>;
type OffsetPage = z.output<typeof userSearchConfig.offsetOutput>;
type CursorPage = z.output<typeof userSearchConfig.cursorOutput>;
type UserPage = z.output<typeof userSearchConfig.output>;

// Preserve the SDK's key and entire function context while validating the requested response mode.
function createCheckedUserListOptions<Page>(input: UserListInput, output: z.ZodType<Page>) {
  const original = orpcQuery.user.list.queryOptions({ input: userSearchConfig.input.parse(input) });
  const queryFn = async (context: Parameters<typeof original.queryFn>[0]) =>
    output.parse(await original.queryFn(context));
  const options = queryOptions<Page, TenonClientError, Page, typeof original.queryKey>({
    queryKey: original.queryKey,
    queryFn,
    placeholderData: keepPreviousData,
    staleTime: 1_000,
  });
  return { ...options, queryFn };
}

// These concrete builders preserve options inference at each public caller boundary.
function getOffsetUserListOptions(input: OffsetInput) {
  return createCheckedUserListOptions(input, userSearchConfig.offsetOutput);
}
function getCursorUserListOptions(input: CursorInput) {
  return createCheckedUserListOptions(input, userSearchConfig.cursorOutput);
}
function getSelectedUserListOptions(input: UserListInput) {
  const parsed = userSearchConfig.input.parse(input);
  return createCheckedUserListOptions<UserPage>(
    parsed,
    parsed.pagination === "cursor" ? userSearchConfig.cursorOutput : userSearchConfig.offsetOutput,
  );
}

export function getUserListQueryOptions(
  input: OffsetInput,
): ReturnType<typeof getOffsetUserListOptions>;
export function getUserListQueryOptions(
  input: CursorInput,
): ReturnType<typeof getCursorUserListOptions>;
export function getUserListQueryOptions(
  input: UserListInput,
): ReturnType<typeof getSelectedUserListOptions>;
// Normalize before key creation; explicit cursor first-page requests have a distinct address.
export function getUserListQueryOptions(
  input: UserListInput,
):
  | ReturnType<typeof getOffsetUserListOptions>
  | ReturnType<typeof getCursorUserListOptions>
  | ReturnType<typeof getSelectedUserListOptions> {
  const parsed = userSearchConfig.input.parse(input);
  return parsed.pagination === "cursor"
    ? getCursorUserListOptions(parsed)
    : getOffsetUserListOptions(parsed);
}

// Authentication retires the entire private family, including every offset and cursor address.
export function clearUserListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.user.list.key() });
}

export function useGetUserList(input: OffsetInput): UseQueryResult<OffsetPage, TenonClientError>;
export function useGetUserList(input: CursorInput): UseQueryResult<CursorPage, TenonClientError>;
export function useGetUserList(input: UserListInput): UseQueryResult<UserPage, TenonClientError>;
// One native Query observer keeps cancellation/cache ownership while seeding only real offset pages.
export function useGetUserList(input: UserListInput) {
  return usePaginatedQuery(getSelectedUserListOptions, input);
}

// Management changes refresh every address without changing its committed query or position.
export function invalidateUserLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: orpcQuery.user.list.key() });
}
