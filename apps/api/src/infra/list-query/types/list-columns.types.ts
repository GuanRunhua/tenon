import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

import type { FilterField, SearchConfig } from "@tenon/contracts";

export type DerivedListField = { type: FilterField["type"]; expression: SQL };
export type ListField = PgColumn | DerivedListField;
export type ListColumnKey<Config extends SearchConfig> =
  | "id"
  | Config["search"][number]
  | Extract<keyof Config["filters"], string>
  | Config["sort"][number];
// Derived predicates may replace only field conditions; ordering, cursor and keyword keys stay physical.
export type ListColumns<Config extends SearchConfig, Table> = (
  table: Table,
) => Record<"id" | Config["search"][number] | Config["sort"][number], PgColumn> &
  Record<Extract<keyof Config["filters"], string>, ListField>;
