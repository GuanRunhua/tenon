# API Runtime and Configuration

Reference for changing API entry points, configuration, authentication setup or logging. The rules are in [apps/api/AGENTS.md](../../apps/api/AGENTS.md).

## Entries

The [Node entry](../../apps/api/src/node.ts) creates its pool, database and auth context once. The [Worker entry](../../apps/api/src/worker.ts) creates request dependencies using Hyperdrive and schedules connection cleanup with `waitUntil`. Both call the same [Hono app](../../apps/api/src/app.ts); generation tools and tests initialize their own contexts through the same configuration boundary.

The development and start scripts read `apps/api/.env.local`. Development runs `src/node.ts` with native Node watch; `pnpm --filter api start` runs `dist/node/node.mjs` with source maps after `pnpm --filter api build:node`. `PORT` defaults to 3000; `/api/health` reports `APP_VERSION` and `APP_COMMIT`. In development, a [read-only migration check](database-workflow.md#development-readiness) runs before auth initialization and listening, including watch restarts. Pending migrations or a check failure close the pool and exit with status 1; no migration is applied. Production/test startup and Workers are unchanged. Stop with SIGINT or SIGTERM to drain HTTP requests before closing the database pool; a second signal joins the running shutdown.

The [seed entry](../../apps/api/src/seed-super-admin.ts) is a Node-only command that creates the first super administrator ([database workflow](database-workflow.md#commands)). It also reads `apps/api/.env.local` and takes the API configuration plus `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` and optional `SUPER_ADMIN_NAME`, which defaults to `Super Admin`.

## Configuration

[The configuration schema](../../apps/api/src/infra/config/schemas/config.schema.ts) validates the PostgreSQL URL, HTTP(S) public origin, authentication secret of at least 32 characters, trusted IP header, version and commit. Log level defaults to `info`. Workers obtain the database URL from the Hyperdrive binding.

`APP_ENV` names the environment, `development`, `test` or `production`, and defaults to `production`. `MAIL_PROVIDER` selects the mail provider. The only one, `log`, writes every message, reset links included, to the log, so validation rejects it when `APP_ENV` is `production` or unset. With `MAIL_PROVIDER` unset there is no provider: password reset is unavailable, and `account.signInOptions` reports it.

Keep the trusted IP header aligned with the deployment: `cf-connecting-ip` on Cloudflare, or the header set by Caddy on the VPS. The [deployment guide](../../deploy/README.md) covers proxy and binding setup.

A new setting also goes in `dev.passThroughEnv` in the root [turbo.json](../../turbo.json): Turbo's strict environment mode drops exported variables it does not list, so a value exported in the shell would never reach `pnpm dev`. Values in `apps/api/.env.local` are read by Node itself and are unaffected.

## Development authentication cookies

Cookies are shared by hostname and path, even when localhost ports differ. In `APP_ENV=development`, `createAuth` uses the Better Auth cookie prefix `tenon-dev-<public origin port>`, derived from `BETTER_AUTH_URL`; a missing or canonical default port (HTTP 80 / HTTPS 443) uses `tenon-dev-default`. HTTPS keeps Better Auth's `__Secure-` prefix and Secure attribute. Each checkout's Admin origin therefore has its own authentication cookies, so another checkout signing in or out cannot replace its session. The same origin still shares its session across tabs.

`test` and `production` keep Better Auth's default cookie names. Enabling the development prefix requires a fresh sign-in once; legacy cookies are not read or cleared. No environment setting or database migration is needed.

## HTTP surface

| HTTP surface | Required behavior |
| --- | --- |
| `/api/auth/*` | Better Auth self-service; public sign-up disabled; admin paths and replaced native profile/session endpoints blocked |
| `/api/rpc/*` | POST-only oRPC; GET returns 405 with `Allow: POST` |
| `GET /api/health` | `{ version, commit }` from validated configuration |

Native `update-user`, `list-sessions`, `revoke-session`, `revoke-sessions` and `revoke-other-sessions` return 404 before auth handling, including trailing, double-slash and percent-encoded path variants. Tenon account RPCs own profile/device operations. Native change-password, get-session and sign-out stay available; password change replaces the current cookie/UUID and revokes others when requested. Wrong-current `INVALID_PASSWORD` remains a native response, mapped to Tenon presentation code12005 by Admin rather than a new RPC status.

## Request IDs

The [request-ID normalizer](../../apps/api/src/infra/log/utils/request-id.util.ts) preserves incoming IDs of 1–128 ASCII word/hyphen characters and generates a UUID for missing, empty or invalid IDs. The response header, public error DTO and JSON log share that ID, including Worker initialization failures. Hono stores it in request context and writes the response header after dispatch, because protocol-created responses can replace earlier headers. RPC adapters read `RequestContext.requestId`, not the original incoming header.

## Error responses and diagnostics

Tenon errors use the shared registry and public DTO schema. oRPC returns the DTO in `data.tenon`; Hono not-found, RPC method rejection, HTTP exceptions and Worker initialization errors return it as the response body. Better Auth keeps its native response format. The [API error status map](../../apps/api/src/infra/orpc/constants/error-status.constants.ts) owns each Tenon code's HTTP status.

`createLogger` accepts request ID, minimum level, service and runtime, plus environment/version/commit after configuration loads. Each line carries an ISO timestamp and its bound context; `child` binds operation or module fields. Pass an exception as `{ error }` to retain its original message and stack with at most five distinct causes. Other fields stay scalar. No arbitrary error properties or raw request snapshots are copied; output failure cannot replace the original result. Logs are console JSON, with no remote collector or tracing integration.

Node and Worker configuration failures omit release context; Node logs once and exits before starting its listener. After configuration loads, database, application and cleanup diagnostics carry the available release values. A Node listener failure records one diagnostic, closes its resources and exits with status 1; an uncaught process exception records a final diagnostic and exits immediately rather than continuing to serve. Worker cleanup stays in `waitUntil` and cannot overwrite a successful response.

## Better Auth failures

The native Auth HTTP boundary initializes a request-local observation marker. Hono `contextStorage()` and `tryGetContext` let Better Auth's synchronous `onAPIError.onError` callback retrieve that request's logger without a global current-request value. The same request scope holds a raw error that Better Auth passes only to its own logger; the record that request writes includes it as `libraryError`, or the request ends with one `auth.library` record.

- Non-APIError values are rethrown synchronously so the Auth HTTP boundary can record the original error once and return Better Auth's native empty-body 500 with `Internal Server Error` status text. Initialization and `onRequest` failures use the same boundary.
- APIError values with status 500 or above are recorded in the callback, then the SDK performs its normal response conversion. Expected APIErrors remain unchanged and unlogged.
- Some endpoints turn APIError into Response before the callback. If a 5xx response has no prior diagnostic, the boundary records status, matched route and request ID without inventing an error or stack.

Diagnostic phases are `auth.callback`, `auth.handler` and `auth.response`. Every path shares the normalized response request ID. Native body, status, status text, cookies, redirects and retry headers remain owned by Better Auth. Calls outside the native HTTP boundary, including `auth.api.*`, keep their caller's error ownership.

The last native security hook uses the request-owned normalized ID, trusted IP and User-Agent through the runtime-injected recorder. Successful email sign-in commits its security record and the auth-owned nullable last-sign-in stamp together, preserving user `updatedAt`; rotation/setup and failures do not stamp it. If that transaction fails, the hook deletes the newly created session and throws before cookie delivery. Compensation failure still returns native 500 without a new cookie, keeps a diagnostic and leaves the residual session to expire.

Known-account rejected sign-ins and wrong-current-password changes record best-effort failures. Recorder diagnostics keep the underlying driver fault instead of SQL wrappers that can bind the attempted email; session-compensation diagnostics use the same boundary for tokens. Successful native password change/reset records only after the complete endpoint, including cleanup, succeeds. Partial native faults receive technical diagnostics because credentials may already have changed; they produce no misleading business failure record. [Security-event regressions](regression-checks.md#account-security-events) own these limits and the Node/Worker evidence.

## Worker builds

`pnpm exec turbo run build --filter=api` builds the shared packages, packs Node ESM, builds the Worker through Vite+ and the Cloudflare plugin, then runs Wrangler against `dist/worker/wrangler.json`. This output config has `no_bundle: true`, so dry runs validate the actual Vite output. A direct `pnpm --filter api build` or Wrangler command requires `pnpm build:packages` first after installation or library changes. The Worker smoke test invokes the same Vite config and loads every emitted ESM chunk in Miniflare with an isolated Hyperdrive database binding. For local Wrangler development, copy `.dev.vars.example` to `.dev.vars` and set the secret; that local file also contains the development origin, version and commit. Override `HYPERDRIVE`'s local connection string for your database. The zero Hyperdrive id is a required configuration placeholder.

The deployable Wrangler configuration has no default `BETTER_AUTH_URL`, `APP_VERSION` or `APP_COMMIT`. A real deployment must explicitly supply all three bindings, the authentication secret, binding id and routes, and keep Hyperdrive query caching disabled. A successful dry run verifies the bundle; requests still fail configuration validation when required runtime bindings are absent.

Local Node/workerd interoperability does not prove production password-hashing CPU limits, Docker/Caddy behavior or deployed proxy trust; the [deployment guide](../../deploy/README.md) records those verification limits.
