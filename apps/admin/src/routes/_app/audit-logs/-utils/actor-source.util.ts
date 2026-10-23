import { queryOptions } from "@tanstack/react-query";
import type { z } from "zod";

import { createReferenceSource } from "#/components/tenon/tenon-table/tenon-table.tsx";
import type { ReferenceOption } from "#/components/tenon/tenon-table/tenon-table.tsx";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import type { userSearchConfig } from "@tenon/contracts";
import { USER_STATUS, USER_STATUSES } from "@tenon/contracts/schemas";

const EVERY_STATUS_FILTER = {
  combinator: "and",
  rules: [{ field: "status", operator: "in", value: [...USER_STATUSES] }],
} satisfies z.input<typeof userSearchConfig.offsetInput>["filter"];

// Former actors stay selectable; the canonical user-list definition owns the raw cache and signal.
export function createActorSource(
  nullOption: ReferenceOption,
  knownOptions: readonly ReferenceOption[],
) {
  return createReferenceSource({
    nullOption,
    knownOptions,
    getQueryOptions: ({ search }) =>
      getUserListQueryOptions({
        page: 1,
        pageSize: 20,
        q: search || undefined,
        filter: EVERY_STATUS_FILTER,
      }),
    transform: (page) => ({
      options: page.items.map((user) => ({
        id: user.id,
        label: user.name,
        description: user.email,
        deleted: user.status === USER_STATUS.DELETED,
      })),
      isTruncated: page.pagination.hasNextPage,
    }),
  });
}

// Without directory permission, this distinct local definition cannot observe a cached user page.
export function createAnonymousActorSource(nullOption: ReferenceOption) {
  const options: ReferenceOption[] = [];
  return createReferenceSource({
    nullOption,
    getQueryOptions: () =>
      queryOptions({
        queryKey: ["audit-log", "actor-options", "anonymous"],
        queryFn: async () => options,
        initialData: options,
        enabled: false,
      }),
    transform: (data) => ({ options: data }),
  });
}
