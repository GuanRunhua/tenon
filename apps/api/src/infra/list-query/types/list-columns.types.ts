import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import type { FilterField, SearchConfig, VALUE_TYPES } from "@tenon/contracts";

// References compare a physical UUID foreign key, so no derived expression stands in for one.
export type DerivedListField = {
  type: Exclude<FilterField["type"], typeof VALUE_TYPES.REFERENCE>;
  expression: SQL;
};
// A related column is matched through EXISTS correlated to the callback's (possibly aliased) table.
export type RelatedListField = { related: PgTable; on: SQL; column: PgColumn };
export type ListField = PgColumn | DerivedListField | RelatedListField;
export type ListColumnKey<Config extends SearchConfig> =
  | "id"
  | Config["search"][number]
  | Extract<keyof Config["filters"], string>
  | Config["sort"][number];
// Derived predicates may replace only field conditions and related columns only keyword matches;
// ordering and cursor keys stay physical.
export type ListColumns<Config extends SearchConfig, Table> = (
  table: Table,
) => Record<"id" | Config["sort"][number], PgColumn> &
  Record<Config["search"][number], PgColumn | RelatedListField> &
  Record<Extract<keyof Config["filters"], string>, PgColumn | DerivedListField>;
