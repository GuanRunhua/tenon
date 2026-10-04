import type { TestProject } from "vite-plus/test/node";

import { createTestDatabase } from "./database.ts";

declare module "vitest" {
  export interface ProvidedContext {
    databaseServerUrl: string;
    databaseUrl: string;
    authSecret: string;
  }
}

export default async function setup(project: TestProject) {
  const source = process.env.DATABASE_URL;
  if (!source) {
    throw new Error("DATABASE_URL is required for isolated API tests");
  }
  const database = await createTestDatabase(source);
  // Tests that depend on table-wide state create their own database on the same server.
  project.provide("databaseServerUrl", source);
  project.provide("databaseUrl", database.url);
  project.provide("authSecret", `${crypto.randomUUID()}${crypto.randomUUID()}`);
  return database.drop;
}
