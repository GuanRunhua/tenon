# API Runtime and Configuration

Reference for changing API entry points, configuration, authentication setup or logging. The rules are in [apps/api/AGENTS.md](../../apps/api/AGENTS.md).

## Entries

The [Node entry](../../apps/api/src/node.ts) creates its pool, database and auth context once. The [Worker entry](../../apps/api/src/worker.ts) creates request dependencies using Hyperdrive and schedules connection cleanup with `waitUntil`. Both call the same [Hono app](../../apps/api/src/app.ts); generation tools and tests initialize their own contexts through the same configuration boundary.

The Node entry reads `apps/api/.env`. `PORT` defaults to 3000; `/api/health` reports `APP_VERSION` and `APP_COMMIT`. Stop with SIGINT or SIGTERM to drain HTTP requests before closing the database pool.

## Configuration

[The configuration schema](../../apps/api/src/infra/config/config.schema.ts) validates the PostgreSQL URL, HTTP(S) public origin, authentication secret of at least 32 characters, trusted IP header, version and commit. Log level defaults to `info`. Workers obtain the database URL from the Hyperdrive binding.

Keep the trusted IP header aligned with the deployment: `cf-connecting-ip` on Cloudflare, or the header set by Caddy on the VPS. The [deployment guide](../../deploy/README.md) covers proxy and binding setup.

## HTTP surface

| HTTP surface | Required behavior |
| --- | --- |
| `/api/auth/*` | Better Auth self-service; public sign-up disabled; `/api/auth/admin/*` blocked |
| `/api/rpc/*` | POST-only oRPC; GET returns 405 with `Allow: POST` |
| `GET /api/health` | `{ version, commit }` from validated configuration |

## Request IDs

The [request-ID normalizer](../../apps/api/src/infra/log/get-request-id.ts) preserves incoming IDs of 1–128 ASCII word/hyphen characters and generates a UUID for missing, empty or invalid IDs. The response header and JSON log share that ID, including Worker initialization failures.

## Wrangler

`pnpm --filter api build` performs a Wrangler dry run. The Worker smoke test loads that real bundle in Miniflare with an isolated Hyperdrive database binding. For local Wrangler development, copy `.dev.vars.example` to `.dev.vars` and set the secret; that local file also contains the development origin, version and commit. Override `HYPERDRIVE`'s local connection string for your database. The zero Hyperdrive id is a required configuration placeholder.

The deployable Wrangler configuration has no default `BETTER_AUTH_URL`, `APP_VERSION` or `APP_COMMIT`. A real deployment must explicitly supply all three bindings, the authentication secret, binding id and routes, and keep Hyperdrive query caching disabled. A successful dry run verifies the bundle; requests still fail configuration validation when required runtime bindings are absent.

Local Node/workerd interoperability does not prove production password-hashing CPU limits, Docker/Caddy behavior or deployed proxy trust; the [deployment guide](../../deploy/README.md) records those verification limits.
