import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";

import type { Config } from "#infra/config/config.schema.ts";
import type { Db } from "#infra/db/create-db.ts";
import * as schema from "#infra/db/schema/auth.table.ts";

export function createAuth(db: Db, config: Config) {
  return betterAuth({
    baseURL: config.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: config.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    emailAndPassword: { enabled: true, disableSignUp: true },
    session: { cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      database: { generateId: false },
      ipAddress: { ipAddressHeaders: [config.TRUSTED_IP_HEADER] },
    },
    plugins: [admin()],
    // The HTTP boundary logs failures with a request id, without auth payloads.
    logger: { disabled: true },
  });
}

export type Auth = ReturnType<typeof createAuth>;
