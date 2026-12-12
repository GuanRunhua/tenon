import { between } from "drizzle-orm";
import type { PgUUID } from "drizzle-orm/pg-core";

const DEMO_UUID_PREFIX = "de000000-0000-4000-8000-";

// Generated UUIDv7 application rows cannot intersect the reserved UUIDv4 fixture range.
export function getDemoFixtureId(index: number) {
  return `${DEMO_UUID_PREFIX}${index.toString(16).padStart(12, "0")}`;
}

// Use the same SQL predicate for results, counts and cursor existence.
export function getDemoFixtureScope(column: PgUUID) {
  return between(column, getDemoFixtureId(1), `${DEMO_UUID_PREFIX}ffffffffffff`);
}

// Lookup endpoints apply the same fixture boundary as lists.
export function isDemoFixtureId(id: string) {
  return id.toLowerCase().startsWith(DEMO_UUID_PREFIX);
}
