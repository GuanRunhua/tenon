import { hashKey, useQuery } from "@tanstack/react-query";
import type {
  DefaultError,
  QueryFunction,
  QueryKey,
  UseQueryOptions,
  UseQueryResult,
} from "@tanstack/react-query";
import type { z } from "zod";

import type { offsetPaginationSchema, cursorPaginationSchema } from "@tenon/contracts";

type PaginatedPage = {
  items: unknown[];
  pagination: z.output<typeof offsetPaginationSchema> | z.output<typeof cursorPaginationSchema>;
};

// The options factory owns normalization, so a position differs only when its key differs.
// Cursor requests and pages never name another position.
function getEffectiveOptions<Input, Options extends { queryKey: QueryKey }>(
  getQueryOptions: (input: Input) => Options,
  input: Input,
  requestKey: QueryKey,
  pagination: PaginatedPage["pagination"],
) {
  const isCursorRequest =
    typeof input === "object" &&
    input !== null &&
    "pagination" in input &&
    input.pagination === "cursor";
  if (isCursorRequest || !("page" in pagination)) {
    return undefined;
  }
  const effective = getQueryOptions({
    ...input,
    page: pagination.page,
    pageSize: pagination.pageSize,
  });
  return hashKey(requestKey) === hashKey(effective.queryKey) ? undefined : effective;
}

// Seed an effective offset page before observers receive it, unless the original request was cancelled.
export function usePaginatedQuery<
  Input,
  Page extends PaginatedPage,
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
      const effective = signal.aborted
        ? undefined
        : getEffectiveOptions(getQueryOptions, input, options.queryKey, response.pagination);
      if (effective) {
        context.client.setQueryData<Page>(effective.queryKey, response);
      }
      return response;
    },
  });
}

// Judge whether a result may move its caller: only a fresh successful offset response read after
// this observer mounted, whose page or size differs from the request. Placeholders, results with
// a read in flight, earlier cached reads and cursor pages never do; the caller owns the write-back.
export function getEffectivePagination<Input, Page extends PaginatedPage, Key extends QueryKey>(
  getQueryOptions: (input: Input) => { queryKey: Key },
  input: NoInfer<Input>,
  query: Pick<
    UseQueryResult<Page, unknown>,
    "data" | "isSuccess" | "isPlaceholderData" | "isFetching" | "isFetchedAfterMount"
  >,
) {
  if (
    !query.data ||
    !query.isSuccess ||
    query.isPlaceholderData ||
    query.isFetching ||
    !query.isFetchedAfterMount
  ) {
    return undefined;
  }
  const { pagination } = query.data;
  if (
    !("page" in pagination) ||
    !getEffectiveOptions(getQueryOptions, input, getQueryOptions(input).queryKey, pagination)
  ) {
    return undefined;
  }
  return pagination;
}
