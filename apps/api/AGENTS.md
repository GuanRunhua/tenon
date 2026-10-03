# apps/api

Hono/oRPC API on Node and Cloudflare Workers: authentication, authorization and persistence. The root [AGENTS.md](../../AGENTS.md) and its reading table apply.

## Modules and layers

- Each business module has one `src/modules/<module>/<module>.router.ts`; other files follow the [module layout](../../AGENTS.md#files-and-layout). The [account router](src/modules/account/account.router.ts) and [service](src/modules/account/services/account.service.ts) are the current examples.
- Only services query the database; routers take dependencies from context and call services. Services also hold business rules, transactions and object-level authorization.
- A service is a plain exported function whose first argument is a [DbExecutor](src/infra/db/db.factory.ts): the database or a transaction. Keep this function-based design, without service classes, DI containers or repository layers.
- A module writes only its own tables and uses another module's services for that module's operations.
- `src/infra/` owns configuration, auth, mail and database infrastructure, oRPC plumbing and technical logging, and never imports business modules. Auth adapters, connection setup, migration tooling and test fixtures are infrastructure, not domain services. Its areas follow the [infrastructure layout](../../AGENTS.md#files-and-layout).

## Runtime

- The [Node](src/node.ts) and [Workers](src/worker.ts) entries create connections, auth instances and other runtime dependencies and pass them to the shared [Hono app](src/app.ts) through context.
- Keep shared code on Web-standard APIs and the Node APIs that Workers `nodejs_compat` supports. Raise a need for filesystem access, child processes or work after the response with the owner before implementing it; keep Worker cleanup in `waitUntil`.
- [config.schema.ts](src/infra/config/schemas/config.schema.ts) defines configuration and [loadConfig](src/infra/config/config.loader.ts) validates it, following the [configuration standard](../../docs/coding-standards/general.md#configuration). Node refuses to start on invalid configuration; Workers returns a generic 500 with a correlated safe log. [Auth generation](auth.config.ts) and [test fixtures](test/runtime.ts) initialize their own context.
- Mail goes through the one [SendMail](src/infra/mail/types/mail.types.ts) function in `src/infra/mail/`. [createMailer](src/infra/mail/mailer.factory.ts) picks the provider named by `MAIL_PROVIDER` and returns none when it is unset, which leaves password reset unavailable. A new provider is a module there plus a configuration value; callers do not change. A real provider catches and safely logs its own failures and sends without delaying the response, so a reset request answers the same for every account.

## RPC and authorization

- Define procedures with the guarded `os` from [procedure.base.ts](src/infra/orpc/procedure.base.ts), but compose module routers with the raw `implementer.router(...)` in [orpc.router.ts](src/modules/orpc.router.ts), so session and access middleware run once.
- Keep the HTTP boundaries: POST-only `/api/rpc/*`, self-service Better Auth under `/api/auth/*`, and `/api/health`. `/api/auth/admin/*`, including normalized paths, stays 404; account administration goes through oRPC services that call Better Auth's server API.
- [auth.factory.ts](src/infra/auth/auth.factory.ts) owns the Better Auth options: public sign-up disabled, cookie session caching disabled, rate limits stored in the database using the configured trusted IP header, database-generated IDs and the plural-table adapter (`usePlural`). Auth failures go through the safe HTTP logger rather than payload-bearing library logs. Only `sendResetPassword` depends on a mail provider; `onPasswordReset` and `revokeSessionsOnPasswordReset` stay unconditional, because Better Auth still accepts a reset token issued before the provider was removed.
- Account state is Tenon-owned: `isSuperAdmin`, `isPasswordSetupRequired`, `disabledAt` and `deletedAt` are Better Auth user additional fields with `input: false`, so self-service endpoints can neither set nor clear them. The admin plugin's role and ban columns stay unused. [getAccountState](src/infra/auth/utils/account-state.util.ts) is the only interpretation of these fields, and two points enforce it:
  - Sign-in: the `session.create.before` hook in `auth.factory.ts` runs after password verification and rejects a disabled account with `ACCOUNT_DISABLED` and a soft-deleted one as a wrong password, without creating a session.
  - Every RPC request: middleware in [procedure.base.ts](src/infra/orpc/procedure.base.ts) loads a fresh session, treats a soft-deleted account as signed out, then `decideAccess` checks the state against the procedure's access metadata. `signed-in` admits an account pending first-password setup; `authenticated` and permission keys return `PASSWORD_SETUP_REQUIRED` for it. Missing or unknown declarations fail closed.
- Better Auth's self-service endpoints check only the session, so disabling or soft-deleting an account must also revoke its sessions.
- Services enforce each operation's object-level rules; UI visibility never grants authorization.

## Database

Bindings of the [database standard](../../docs/coding-standards/database.md). Commands, the table template and the auth-regeneration checklist are in the [database workflow](../../docs/api/database-workflow.md).

- PostgreSQL 18, Drizzle Relations v2 and the `pg` driver. Tables live in `src/infra/db/schema/<group>.table.ts`; every `defineRelations` call lives in [relations.ts](src/infra/db/relations.ts).
- Define tables through `pgTableCreator((name) => name, "snake_case")`, so runtime and migration column names match.
- Primary keys default to ``sql`uuidv7()` ``; time columns use `timestamp({ withTimezone: true })`. Better Auth's `rateLimits.lastRequest` keeps its epoch-millisecond `customType` mapping.
- Use database defaults instead of Drizzle's `$defaultFn` and `$onUpdate`, which never reach migration SQL; services set `updatedAt` in update statements.
- Read related data with `db.query.*`; write with Drizzle `insert`, `update` and `delete`. Raw SQL goes through Drizzle's parameterized `sql` template.
- Migrations connect to PostgreSQL directly, not through Hyperdrive.

## Errors and logging

Bindings of the [errors](../../docs/coding-standards/general.md#errors) and [logging](../../docs/coding-standards/general.md#logging) standards:

- Expected failures throw the contract's declared errors. Unexpected errors go through [error mapping](src/infra/orpc/interceptors/error-mapping.interceptor.ts), which logs them with the request ID and returns a generic internal error without a stack trace.
- The RPC handler answers 500 for a code outside oRPC's common status map, so every other declared error code needs its HTTP status in `RPC_ERROR_STATUS_MAP` in the same file. [Its test](src/infra/orpc/interceptors/error-mapping.interceptor.test.ts) fails on a declared code without one.
- Log through the shared [JSON logger](src/infra/log/logger.factory.ts) and [request-ID normalizer](src/infra/log/utils/request-id.util.ts); the ID rules are in [API runtime](../../docs/api/runtime.md#request-ids).
- [describeError](src/infra/log/utils/describe-error.util.ts) keeps only safe cause fields such as SQLSTATE, constraint and recognized transport codes. RPC logs use the matched procedure path, HTTP logs a registered route pattern, and Worker logs a fixed phase.

## Type checking

- [tsconfig.json](tsconfig.json) sets `skipLibCheck` because the locked Better Auth and Drizzle declarations reference optional runtimes and fail under the locked TypeScript version. It skips vendor declarations only: application source and contracts stay strictly checked, with no suppressions or casts to bypass errors.

## Not implemented yet

- Role and permission loading: read authoritative permissions per request without caching, and interpret them with the shared `defineAbilityFor`. Until then the empty catalog denies every permission key.
- Object-level rules for account management: super-admin protection, the last usable super admin and target-account state.
- An audit module: business audit records go in the database, separate from technical logs.

## Validation

- Every new or changed procedure gets oRPC integration tests against real PostgreSQL that cover the [API regression checks](../../docs/api/regression-checks.md). Complex service rules may also get direct service tests against the real database.
- Keep the Node integration tests and the Miniflare smoke test of the real Wrangler bundle green, including authentication, session and password-hash interoperability. Before deployment, measure Better Auth password-hashing CPU cost in a real Cloudflare test environment; local success does not establish production CPU limits ([deployment guide](../../deploy/README.md)).
- One file: `pnpm --filter api exec vitest run <path>`, with the test database prerequisite from the root [commands](../../AGENTS.md#commands).
