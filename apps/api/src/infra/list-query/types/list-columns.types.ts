import type { PgColumn } from "drizzle-orm/pg-core";

import type { ListDefinition } from "@tenon/contracts";

export type ListColumnKey<Definition extends ListDefinition> =
  | "id"
  | Definition["search"][number]
  | Extract<keyof Definition["filters"], string>
  | Definition["sort"][number];

export type ListColumns<Definition extends ListDefinition, Table> = (
  table: Table,
) => Record<ListColumnKey<Definition>, PgColumn>;
