import { drizzle } from "drizzle-orm/node-postgres";
import type { Client, Pool } from "pg";

import { relations } from "./relations.ts";

export function createDb(client: Client | Pool) {
  return drizzle({ client, relations });
}

export type Db = ReturnType<typeof createDb>;
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];
