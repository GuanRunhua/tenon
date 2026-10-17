import type { QueryFunction, QueryKey, UseQueryOptions } from "@tanstack/react-query";
import type { z } from "zod";

import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import type { createListSearchSchema } from "#/routes/_app/-utils/list-search.util.ts";
import type {
  cursorPaginationSchema,
  ListPagination,
  offsetPaginationSchema,
  SearchConfig,
} from "@tenon/contracts";

import type { ListInput } from "./list-search.types.ts";

// One response page of a list's declared rows in its fixed pagination mode.
type TablePage<Config extends SearchConfig, Pagination extends ListPagination> = {
  items: z.output<Config["item"]>[];
  pagination: Pagination extends "cursor"
    ? z.output<typeof cursorPaginationSchema>
    : z.output<typeof offsetPaginationSchema>;
};

type ScopeKey<Config extends SearchConfig, Pagination extends ListPagination> = Exclude<
  keyof ListInput<Config, Pagination>,
  "pagination" | "page" | "pageSize" | "sort" | "q" | "filter" | "after" | "before"
>;
// Fixed request scopes outside the list-owned search, such as a role's members or one audit
// target; a list whose API declares none accepts no scope.
export type ListScope<Config extends SearchConfig, Pagination extends ListPagination> = [
  ScopeKey<Config, Pagination>,
] extends [never]
  ? never
  : Partial<Pick<ListInput<Config, Pagination>, ScopeKey<Config, Pagination>>>;

// A paged list declared once: its contracts search config, fixed pagination mode, the URL schema
// built from both, and the list API's checked query options.
export type TableConfig<
  Config extends SearchConfig = SearchConfig,
  Pagination extends ListPagination = ListPagination,
  Key extends QueryKey = QueryKey,
> = {
  searchConfig: Config;
  pagination: Pagination;
  searchSchema: ReturnType<typeof createListSearchSchema<Config, Pagination>>;
  queryOptions: (
    input: ListInput<Config, Pagination>,
  ) => UseQueryOptions<
    TablePage<Config, Pagination>,
    TenonClientError,
    TablePage<Config, Pagination>,
    Key
  > & { queryFn: QueryFunction<TablePage<Config, Pagination>, Key> };
};
