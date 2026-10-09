import { hashKey, useQuery } from "@tanstack/react-query";
import type { DefaultError, QueryFunction, QueryKey, UseQueryOptions } from "@tanstack/react-query";
import type { z } from "zod";

import type {
  offsetPaginationSchema,
  cursorPaginationSchema,
  ListPagination,
} from "@tenon/contracts";

// Seed an effective offset page before observers receive it, unless the original request was cancelled.
export function usePaginatedQuery<
  Input extends { page?: number; pageSize?: number; pagination?: ListPagination },
  Page extends {
    items: unknown[];
    pagination: z.output<typeof offsetPaginationSchema> | z.output<typeof cursorPaginationSchema>;
  },
  QueryError = DefaultError,
  Key extends QueryKey = QueryKey,
>(
  getQueryOptions: (input: Input) => UseQueryOptions<Page, QueryError, Page, Key> & {
    queryFn: QueryFunction<Page, Key>;
  },
  input: NoInfer<Input>,
) {
  const options = getQueryOptions(input);
  return useQuery({
    ...options,
    queryFn: async (context) => {
      // Reading Query's signal also opts into cancellation when the last observer unmounts.
      const { signal } = context;
      const response = await options.queryFn(context);
      if (!signal.aborted && input.pagination !== "cursor" && "page" in response.pagination) {
        const effective = getQueryOptions({
          ...input,
          page: response.pagination.page,
          pageSize: response.pagination.pageSize,
        });
        if (hashKey(options.queryKey) !== hashKey(effective.queryKey)) {
          context.client.setQueryData<Page>(effective.queryKey, response);
        }
      }
      return response;
    },
  });
}
