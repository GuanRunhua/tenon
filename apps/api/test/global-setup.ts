import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";

import { createDb } from "#infra/db/create-db.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    authSecret: string;
  }
}

export default async function setup(project: TestProject) {
  const source = process.env.DATABASE_URL;
  if (!source) {
    throw new Error("DATABASE_URL is required for isolated API tests");
  }
  const name = `tenon_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: source, max: 1 });
  let created = false;

  async function cleanup() {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      }
    } finally {
      await admin.end();
    }
  }

  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const databaseUrl = new URL(source);
    databaseUrl.pathname = `/${name}`;
    const pool = new Pool({ connectionString: databaseUrl.href });
    try {
      await migrate(createDb(pool), {
        migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)),
      });
    } finally {
      await pool.end();
    }
    project.provide("databaseUrl", databaseUrl.href);
    project.provide("authSecret", `${crypto.randomUUID()}${crypto.randomUUID()}`);
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
