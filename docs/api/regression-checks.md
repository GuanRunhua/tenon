# API Regression Checks

Required coverage for API behavior: read before changing modules or RPC, authentication, runtime, configuration, logging, database mappings or tests. It defines what must hold; the linked tests are the current implementations. The [testing standard](../coding-standards/testing.md) also applies.

## Running

Export `DATABASE_URL` in the calling shell before running `pnpm check` at the root. It selects a PostgreSQL server: each API test run creates, migrates and drops its own `tenon_test_<random>` database. Tests do not migrate or write application tables in the database named by that URL. Node 26's `--run` does not forward `--env-file` values to the script; use exported environment variables or load the file in a Node process that spawns pnpm with `env: process.env`.

[Global setup](../../apps/api/test/global-setup.ts) owns the temporary database lifecycle, including failure cleanup; the role must be able to create and drop databases. Each test creates unique fixtures and asserts only its own rows. Use the [real test runtime](../../apps/api/test/runtime.ts) to call `app.fetch` and a typed oRPC client through the real HTTP/auth path. The successful session flow creates a user through Better Auth's server API, signs in over HTTP, then calls `account.me` with the returned session.

## Required behavior

Every new or changed procedure requires integration tests through oRPC against real PostgreSQL, without ORM mocks, covering the API-operation cases in the testing standard.

The current [account contract](../../packages/contracts/src/modules/account/account.contract.ts) accepts no input and returns exactly `{ id, email, name }`; its [service](../../apps/api/src/modules/account/services/account.service.ts) consumes `DbExecutor` and the resolved actor. Preserve the following applicable cases:

| Condition | Required result |
| --- | --- |
| Signed-in `account.me` | Exactly the contract fields; session middleware runs once and refreshed cookies reach the response |
| No session | `UNAUTHORIZED`; Admin resolves the absent session to `me: null` |
| Sign-out completed | The formerly valid cookie is rejected with `UNAUTHORIZED` |
| Unexpected `me` input | `BAD_REQUEST` |
| Unexpected backend failure | Generic `INTERNAL_SERVER_ERROR`; correlated safe log without auth data; Admin retains a route error |
| Missing, empty or invalid request ID | Generated UUID shared by logs and response, including Worker initialization failure; valid IDs preserved |
| Unconfigured authentication-secret example | Configuration validation fails; malformed-secret diagnostics do not echo secret values |
| GET RPC | 405 with `Allow: POST` |
| Better Auth admin HTTP paths, including normalized variants | 404 even with an admin session |
| Public sign-up attempt | No user is created |
| Missing or unknown access declaration | Access-coverage failure and runtime denial; no permission granted by the empty catalog |
| Exhausted auth rate limit | 429 with a finite positive retry delay; timestamps persist, expired windows reset and subsequent requests increment correctly |

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [account.router.test.ts](../../apps/api/src/modules/account/account.router.test.ts) | Output fields, one session lookup, refreshed cookie, sign-out revocation, input rejection, errors/logging, blocked admin paths and sign-up |
| [app.test.ts](../../apps/api/src/app.test.ts) and [Worker tests](../../apps/api/src/worker.test.ts) | Valid/invalid request IDs, matched routes/fixed phases, safe database/transport causes, generic public failures, excluded private bound values and invalid output data |
| [describe-error.test.ts](../../apps/api/src/infra/log/describe-error.test.ts) | Bounded cyclic causes, exclusion of unknown text/arbitrary metadata, preservation of known transport codes |
| [load-config.test.ts](../../apps/api/src/infra/config/load-config.test.ts) | Validated configuration without echoing malformed secret values |
| [modules/index.test.ts](../../apps/api/src/modules/index.test.ts) | Nonempty router walk and a valid resolved access level for every procedure; remove one declaration once to see it fail, then restore it. The test does not prove metadata was declared exactly once |
| [create-auth.test.ts](../../apps/api/src/infra/auth/create-auth.test.ts) | Physical schema, database-generated IDs and real rate-limit timestamp comparisons, updates and resets |
| [worker.test.ts](../../apps/api/src/worker.test.ts) | Real Wrangler bundle on workerd, health, sign-in and typed RPC; password hashing and sessions work from Node to Worker and Worker to Node |

## Worker smoke test

Keep both the Node integration tests and the real bundled Worker smoke test green. The [Worker setup](../../apps/api/src/worker.test.ts) uses `convertV4MiniflareOptions({ rootPath: bundleDirectory, ... })` so Miniflare resolves the temporary bundle inside its module root. Follow that setup when diagnosing a bare workerd internal error; Hyperdrive emulation also requires a password in the database URL.

## Cross-workspace checks

For browser startup, cached/unauthorized/error/shell behavior and public-client type inference, also follow [Admin validation](../../apps/admin/AGENTS.md#validation). A real browser startup check must observe the initial account RPC before application rendering; shell prerendering must make no API request. Preserve [empty-catalog ability denial](../../packages/contracts/src/permissions/ability.test.ts) when authorization contracts change. Finish code changes with root `pnpm check`; local tests and dry runs do not substitute for deployment verification.
