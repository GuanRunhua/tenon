import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { auditLogSearchConfig } from "@tenon/contracts";

type Input = z.input<typeof auditLogSearchConfig.cursorInput>;
type Page = z.output<typeof auditLogSearchConfig.cursorOutput>;

// The log pages by cursor only; validate before key construction and before exposing rows.
export function getAuditLogListQueryOptions(input: Input) {
  const original = orpcQuery.auditLog.list.queryOptions({
    input: auditLogSearchConfig.cursorInput.parse(input),
  });
  const queryFn = async (context: Parameters<typeof original.queryFn>[0]) =>
    auditLogSearchConfig.cursorOutput.parse(await original.queryFn(context));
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

// Records belong to the signed-in account and are removed at its authentication boundary.
export function clearAuditLogListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.auditLog.list.key() });
}

// Reopening the history drawer must recheck for new writes even if its cached page is still fresh.
export function useGetAuditLogList(input: Input) {
  return usePaginatedQuery(
    (request: Input) => ({ ...getAuditLogListQueryOptions(request), refetchOnMount: "always" }),
    input,
  );
}
