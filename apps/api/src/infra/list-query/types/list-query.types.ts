import type { SQL } from "drizzle-orm";
import type { z } from "zod";

import type { createSearchConfig, ListItemSchema, ListPagination } from "@tenon/contracts";

type SharedConfig = ReturnType<
  typeof createSearchConfig<
    ListItemSchema,
    Record<string, { valueType: "text"; search: true; sort: true }>
  >
>;
// Reuse the normalized schema boundary while callers retain their concrete config's narrower keys.
export type ListQueryInput<Mode extends ListPagination = ListPagination> = Mode extends "offset"
  ? z.output<SharedConfig["offsetInput"]>
  : z.output<SharedConfig["cursorInput"]>;

export type ListPredicate<Table> = (table: Table) => SQL;
export type ListPageQuery<Table> = {
  where: ListPredicate<Table>;
  orderBy: (table: Table) => SQL[];
  limit: number;
};
export type OffsetCallbacks<Table, Item> = {
  scope: (table: Table) => SQL | undefined;
  count: (where: ListPredicate<Table>) => PromiseLike<number>;
  rows: (query: ListPageQuery<Table> & { offset: number }) => PromiseLike<Item[]>;
};
export type CursorCallbacks<Table, Item> = {
  scope: (table: Table) => SQL | undefined;
  rows: (
    query: ListPageQuery<Table> & { cursorValue: (table: Table) => SQL<unknown> },
  ) => PromiseLike<{ item: Item; cursorValue: unknown }[]>;
  exists: (where: ListPredicate<Table>) => PromiseLike<boolean>;
};
