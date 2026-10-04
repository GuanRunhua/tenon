import type { SQL } from "drizzle-orm";
import type { z } from "zod";

import type {
  defineListQuery,
  FilterFields,
  ListItemSchema,
  ListPagination,
} from "@tenon/contracts";

// Derive the shared normalized request shape from contracts without admitting quick-filter overrides.
export type ListQueryInput<Mode extends ListPagination = ListPagination> = z.output<
  ReturnType<
    typeof defineListQuery<
      ListItemSchema,
      Mode,
      readonly [],
      {},
      FilterFields,
      readonly [string, ...string[]]
    >
  >["input"]
>;

export type ListPredicate<Table> = (table: Table) => SQL;
export type ListPageQuery<Table> = {
  where: ListPredicate<Table>;
  orderBy: (table: Table) => SQL[];
  limit: number;
};
export type OffsetCallbacks<Table, Item> = {
  count: (where: ListPredicate<Table>) => PromiseLike<number>;
  rows: (query: ListPageQuery<Table> & { offset: number }) => PromiseLike<Item[]>;
};
export type CursorCallbacks<Table, Item> = {
  rows: (
    query: ListPageQuery<Table> & { cursorValue: (table: Table) => SQL<unknown> },
  ) => PromiseLike<{ item: Item; cursorValue: unknown }[]>;
  exists: (where: ListPredicate<Table>) => PromiseLike<boolean>;
};
