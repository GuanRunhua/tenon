import { betterAuth } from "better-auth";
import type { ExecutionContext } from "hono";
import { Client } from "pg";

import { app } from "#/app.ts";
import { createAuth } from "#/infra/auth/auth.factory.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { createDb } from "#/infra/db/db.factory.ts";
import { recordSecurityAudit } from "#/modules/audit-log/services/security-audit.service.ts";

import { createAuthObservationFixture } from "./auth-observation.ts";

type Bindings = { HYPERDRIVE: { connectionString: string }; [key: string]: unknown };

// This test-owned route reaches the shared HTTP boundary without either protocol's error handling.
app.get("/test/http-non-error", () => {
  const failure: unknown = "worker-http-string-fault";
  throw failure;
});

// Bundle the real app and auth factory with test-owned SDK hooks to exercise every error lifecycle in workerd.
export default {
  // Keep real database/configuration setup while limiting fault injection to test-owned routes and hooks.
  async fetch(request: Request, env: Bindings, context: ExecutionContext) {
    const config = loadConfig({ ...env, DATABASE_URL: env.HYPERDRIVE.connectionString });
    const client = new Client({ connectionString: config.DATABASE_URL });
    await client.connect();
    try {
      const db = createDb(client);
      const production = createAuth(db, config, undefined, (request, event) =>
        recordSecurityAudit(db, request, event),
      );
      const fixture = createAuthObservationFixture(production);
      if (request.headers.get("x-fixture-baseline") === "true") {
        // Native responses only; production's onAPIError keeps the library's fallback log unreachable.
        return await betterAuth({
          ...fixture.options,
          onAPIError: undefined,
          logger: { disabled: true },
        }).handler(request);
      }
      const auth = request.url.endsWith("/initialization")
        ? betterAuth({
            ...fixture.options,
            plugins: [
              ...fixture.options.plugins,
              {
                id: "initialization-failure",
                // Reject before router creation to exercise the outer HTTP boundary.
                init() {
                  throw new Error("auth initialization failed", {
                    cause: new Error("initialization cause"),
                  });
                },
              },
            ],
          })
        : fixture;
      return await app.fetch(request, { config, db, auth, runtime: "worker" }, context);
    } finally {
      context.waitUntil(client.end());
    }
  },
};
