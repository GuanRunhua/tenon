import type { z } from "zod";

import { useGetUserList } from "#/lib/apis/user/get-user-list.api.ts";
import type { ReferenceOptionsResult } from "#/routes/_app/-components/tenon-table/tenon-table.tsx";
import type { userSearchConfig } from "@tenon/contracts";
import { USER_STATUS, USER_STATUSES } from "@tenon/contracts/schemas";

const ACTOR_PAGE_SIZE = 20;
// The user list hides deleted users unless a status condition selects them; former actors stay
// pickable, so the condition names every status.
const EVERY_STATUS_FILTER = {
  combinator: "and",
  rules: [{ field: "status", operator: "in", value: [...USER_STATUSES] }],
} satisfies z.input<typeof userSearchConfig.offsetInput>["filter"];

// Actor choices come from the user list, searched by the picker's settled keyword.
export function useActorOptions(keyword: string): ReferenceOptionsResult {
  const query = useGetUserList({
    page: 1,
    pageSize: ACTOR_PAGE_SIZE,
    q: keyword || undefined,
    filter: EVERY_STATUS_FILTER,
  });
  return {
    options:
      query.data?.items.map((user) => ({
        id: user.id,
        label: user.name,
        description: user.email,
        deleted: user.status === USER_STATUS.DELETED,
      })) ?? [],
    // Rows kept from the previous keyword are shown as still loading until this keyword answers.
    isLoading: query.isPending || query.isPlaceholderData,
    isError: query.isError,
    error: query.error,
    hasMore: query.data?.pagination.hasNextPage,
    refetch: query.refetch,
  };
}
