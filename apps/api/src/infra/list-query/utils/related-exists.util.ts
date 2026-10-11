import { and, exists, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";
import type { PgTable } from "drizzle-orm/pg-core";

// `on` correlates through the caller's (possibly aliased) table, so one predicate fits every query.
export function relatedExists(related: PgTable, on: SQL, condition?: SQL) {
  return exists(
    new QueryBuilder()
      .select({ one: sql`1` })
      .from(related)
      .where(and(on, condition)),
  );
}
