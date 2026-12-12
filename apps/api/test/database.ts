import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { createDb } from "#/infra/db/db.factory.ts";

// Creates and migrates a uniquely named database on the server serverUrl points at; drop()
// removes it, including after a failed creation.
export async function createTestDatabase(serverUrl: string) {
  const name = `tenon_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: serverUrl, max: 1 });
  let created = false;

  async function drop() {
    try {
      if (created) {
        // FORCE can require permission to signal a backend the test role does not own.
        await admin.query(`DROP DATABASE "${name}"`);
      }
    } finally {
      await admin.end();
    }
  }

  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const databaseUrl = new URL(serverUrl);
    databaseUrl.pathname = `/${name}`;
    const pool = new Pool({ connectionString: databaseUrl.href });
    try {
      await migrate(createDb(pool), {
        migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
      });
    } finally {
      await pool.end();
    }
    return { url: databaseUrl.href, drop };
  } catch (error) {
    await drop();
    throw error;
  }
}
