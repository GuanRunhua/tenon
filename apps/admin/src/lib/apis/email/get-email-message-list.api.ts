import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";

import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { emailMessageSearchConfig } from "@tenon/contracts";

type Input = z.input<typeof emailMessageSearchConfig.cursorInput>;
type Page = z.output<typeof emailMessageSearchConfig.cursorOutput>;

// The delivery log pages by cursor only; validate before key construction and before exposing rows.
export function getEmailMessageListQueryOptions(input: Input) {
  const original = orpcQuery.email.listMessages.queryOptions({
    input: emailMessageSearchConfig.cursorInput.parse(input),
  });
  const queryFn = async (context: Parameters<typeof original.queryFn>[0]) =>
    emailMessageSearchConfig.cursorOutput.parse(await original.queryFn(context));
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

// Delivery log entries name recipients, so they are removed at the account's authentication boundary.
export function clearEmailMessageListCache(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: orpcQuery.email.listMessages.key() });
}

// The shared observer keeps the native signal; cursor responses never seed a corrected address.
export function useGetEmailMessageList(input: Input) {
  return usePaginatedQuery(getEmailMessageListQueryOptions, input);
}
