# apps/api

Hono/oRPC API on Node and Cloudflare Workers: authentication, authorization and persistence. The root [AGENTS.md](../../AGENTS.md) and its reading table apply.

## Modules and layers

- Each business module has one `src/modules/<module>/<module>.router.ts`; other files follow the [module layout](../../AGENTS.md#files-and-layout). The [account router](src/modules/account/account.router.ts) and [service](src/modules/account/services/account.service.ts) are the current examples.
- Only services query the database; routers take dependencies from context and call services. Services also hold business rules, transactions and object-level authorization.
- A service is a plain exported function whose first argument is a [DbExecutor](src/infra/db/db.factory.ts): the database or a transaction. Keep this function-based design, without service classes, DI containers or repository layers.
- A module writes only its own tables and uses another module's services for that module's operations. The `user` module owns administrative `users` fields as defined in [architecture](../../docs/architecture.md#business-modules); credential and access helpers in auth infrastructure receive the same transaction.
- `src/infra/` owns configuration, auth, mail and database infrastructure, oRPC plumbing and technical logging, and never imports business modules. Auth adapters, connection setup, migration tooling and test fixtures are infrastructure, not domain services. Its areas follow the [infrastructure layout](../../AGENTS.md#files-and-layout).

## Runtime

- The [Node](src/node.ts) and [Workers](src/worker.ts) entries create connections, auth instances and other runtime dependencies and pass them to the shared [Hono app](src/app.ts) through context.
- Keep shared code on Web-standard APIs and the Node APIs that Workers `nodejs_compat` supports. Raise a need for filesystem access, child processes or work after the response with the owner before implementing it; keep Worker cleanup in `waitUntil`.
- [config.schema.ts](src/infra/config/schemas/config.schema.ts) defines configuration and [loadConfig](src/infra/config/config.loader.ts) validates it, following the [configuration standard](../../docs/coding-standards/general.md#configuration). Node refuses to start on invalid configuration; Workers returns an internal DTO with a correlated diagnostic log. [Auth generation](auth.config.ts) and [test fixtures](test/runtime.ts) initialize their own context.
- Mail goes through the one [SendMail](src/infra/mail/types/mail.types.ts) function in `src/infra/mail/`. [createMailer](src/infra/mail/mailer.factory.ts) picks the provider named by `MAIL_PROVIDER` and returns none when it is unset, which leaves password reset unavailable. A new provider is a module there plus a configuration value; callers do not change. A real provider catches and safely logs its own failures and sends without delaying the response, so a reset request answers the same for every account.

## RPC and authorization

- Define procedures with the guarded `os` from [orpc.base.ts](src/infra/orpc/orpc.base.ts), but compose module routers with the raw `implementer.router(...)` in [orpc.router.ts](src/modules/orpc.router.ts), so session and access middleware run once.
- Keep the HTTP boundaries: POST-only `/api/rpc/*`, self-service Better Auth under `/api/auth/*`, and `/api/health`. `/api/auth/admin/*`, including normalized paths, stays 404; account administration goes through oRPC services using transactional auth helpers and Better Auth's server API for setup emails.
- [auth.factory.ts](src/infra/auth/auth.factory.ts) owns the Better Auth options: public sign-up disabled, cookie session caching disabled, rate limits stored in the database using the configured trusted IP header, database-generated IDs and the plural-table adapter (`usePlural`). Auth failures use the request-local [observer](src/infra/auth/utils/auth-error.util.ts) and HTTP boundary. The library logger never prints: it keeps a raw error that Better Auth gives only to its logger (such as getSession's database failure behind a causeless 500) on the request, and the boundary that writes that request's single record adds it as `libraryError`; a kept error that no record takes gets its own `auth.library` record when the request ends. Only `sendResetPassword` depends on a mail provider; `onPasswordReset` and `revokeSessionsOnPasswordReset` stay unconditional, because Better Auth still accepts a reset token issued before the provider was removed.
- Account state is Tenon-owned: `isSuperAdmin`, `isPasswordSetupRequired`, `disabledAt` and `deletedAt` are Better Auth user additional fields with `input: false`, so self-service endpoints can neither set nor clear them. The admin plugin's role and ban columns stay unused. [getAccountState](src/infra/auth/utils/account-state.util.ts) is the only interpretation of these fields, and two points enforce it:
  - Sign-in: the `session.create.before` hook in `auth.factory.ts` runs after password verification and rejects a disabled account with `ACCOUNT_DISABLED` and a soft-deleted one as a wrong password, without creating a session.
  - Every RPC request: middleware in [orpc.base.ts](src/infra/orpc/orpc.base.ts) loads a fresh session, treats a soft-deleted account as signed out, then calls transport-independent [checkAccess](src/infra/auth/utils/access.util.ts) with the policy and `{ state, permissions, isSuperAdmin }`. Valid explicit public passes; otherwise absent/deleted, disabled and pending state precede authorization. Only the two initialization policies permit pending setup. Missing/malformed declarations fail closed even for super administrators.
- [loadActorPermissions](src/infra/auth/utils/permission.util.ts) reads the live-role permission union for the fresh actor on every request; retired keys grant nothing. Super administrators receive all catalog keys without a role query. Permission access uses shared `defineAbilityFor` / `isAuthorized`; `AUTHORIZATION.SUPER_ADMIN` checks the actor flag after account-state precedence. `account.me` exposes that flag and the same grants. Account state uses shared `USER_STATUS` constants.
- Better Auth's self-service endpoints check only the session. Disable, soft delete and initial-password reset call [revokeAccountAccess](src/infra/auth/utils/account-access.util.ts) in the business transaction to delete every target session and unused reset token. Enable and restore recreate neither.
- User services lock the target row before applying shared `getAllowedUserOperations` and writing. Every super-admin target is protected; self-disable, self-delete and self-reset are protected; state conflicts fail without changes. Restore preserves disabled and pending-setup flags. UI visibility never grants authorization.

## Business audit writes

- Wrap management writes in [runAuditedOperation](src/modules/audit-log/services/audit-log.service.ts). Execute the mutation through its transaction and return the result, target ID and whitelisted changes; a success audit insert must commit with the mutation.
- The wrapper records expected business rejections after rollback. Permission/input failures stay outside it; unexpected faults produce technical diagnostics rather than business records. If recording a rejection fails, log that fault and preserve the original rejection.
- Supply the normalized request ID, trusted configured IP header and User-Agent from context. The calling module owns its audit payload whitelist; constrain actual callback returns and metadata to its types, since the generic audit service cannot enforce module-specific fields.
- [User audit types](src/modules/user/types/user-audit.types.ts) allow only changed `name`, `email`, `disabled`, `deleted` and `passwordSetupRequired` and sorted role-key arrays (`roles`); creation records only credential/account changes, and failed creation without a target records the normalized email. Only dedicated setup-mail requests record setupEmailRequested. Passwords, hashes and tokens stay excluded.
- Hash create/reset passwords before entering the audit transaction. Keep email conflicts, provider availability and locked target-state checks inside it so rejected business operations still receive failure records.
- Request setup mail only after the transaction commits. Preflight provider availability, and reject a disabled reset target when mail was requested. Creation has no mail-provider preflight or delivery. Reset post-commit SDK failures are logged without changing the successful credential response. For dedicated `user.sendSetupEmail`, delivery is the operation's purpose: an SDK failure becomes an internal exception with its original cause, logged once by the owning boundary; its accepted-request audit remains committed. Follow the [user/audit regression contract](../../docs/api/regression-checks.md#user-management-and-audit-contract) when changing these boundaries.

## Role ownership and locking

- The role module owns `roles`, `role_permissions` and `user_roles`. User services read/change memberships through [role membership services](src/modules/role/services/role-membership.service.ts); auth infrastructure derives grants directly from their physical tables.
- Assignment writes lock users before roles, each group in ascending ID order in SQL. `user.setRoles` takes the user's `FOR UPDATE`, then requested roles' `FOR SHARE`; member add/remove takes users' `FOR SHARE`, then the role's `FOR UPDATE`. Role update/delete/restore takes the role lock. User deletion clears memberships inside its existing locked transaction.
- Role keys and names stay reserved after deletion. PostgreSQL unique expression indexes cover lowercased English and Chinese fallback names. Create/update uses a savepoint so a concurrent unique violation rolls back before querying its winner; errors choose key, English, then Chinese collisions deterministically. If that winner has changed, the observed constraint still maps to a role conflict with its original cause.
- Role audits whitelist key, names, sorted permissions and deleted state, with only actually added/removed user IDs in details. Role deletion clears assignments and records removed users; restoration recreates none. `user.setRoles` records sorted role-key changes, and disabling retains memberships. User membership deletion uses `DELETE RETURNING` to audit only rows it actually removed, even if a role deletion ran after its initial read.

## Database

Bindings of the [database standard](../../docs/coding-standards/database.md). Commands, the table template and the auth-regeneration checklist are in the [database workflow](../../docs/api/database-workflow.md).

- PostgreSQL 18, Drizzle Relations v2 and the `pg` driver. Tables live in `src/infra/db/schema/<group>.table.ts`; every `defineRelations` call lives in [relations.ts](src/infra/db/relations.ts).
- Define tables through `pgTableCreator((name) => name, "snake_case")`, so runtime and migration column names match.
- Primary keys default to ``sql`uuidv7()` ``; time columns use `timestamp({ withTimezone: true })`. Better Auth's `rateLimits.lastRequest` keeps its epoch-millisecond `customType` mapping.
- Use database defaults instead of Drizzle's `$defaultFn` and `$onUpdate`, which never reach migration SQL; services set `updatedAt` in update statements. Sparse layout preferences have the explicit [contract-default exception](../../docs/api/database-workflow.md#application-tables); SQL still enforces an object and the column default.
- Read related data with `db.query.*`; write with Drizzle `insert`, `update` and `delete`. Raw SQL goes through Drizzle's parameterized `sql` template.
- Migrations connect to PostgreSQL directly, not through Hyperdrive.

## List queries

- Start from [createListQuery](src/infra/list-query/list-query.base.ts) with (config, originalTable, columns), retaining the concrete createSearchConfig result. [ListColumns](src/infra/list-query/types/list-columns.types.ts) maps id, keyword and sort keys to physical columns; filter-only keys may use a module-owned { type, expression } derived field. Resolve every mapping from the callback's table so relational aliases remain valid.
- compile(input) returns where(table) and orderBy(table). The helper exposes both paginateOffset and paginateCursor; services branch on the validated request's pagination discriminator, execute queries and own business scope. Config does not select pagination, and no scalar quick-filter predicate is separately stacked.
- Apply identical module scope to count, rows, exists and offset retries. The compiler covers independent keyword plus the full validated field expression. Users status follows deleted > disabled > password-setup-required > active; default scope excludes deleted unless a positive equality/membership explicitly selects it, after which the entire expression still applies. The Users `roles` UUID scope independently uses live-role membership and always excludes deleted users in count, rows, retries and cursor existence; disabled members remain eligible. Role lists select offset schemas and apply the same positive-deleted expression policy to count and rows.
- Check keyword/filter mappings at helper creation: keyword/text require physical text/varchar/char; enum accepts compatible text/native enums and restricts choices to enumValues when present. Derived conditions declare the same validated query family as config metadata and remain module-owned rather than inferred from display labels.
- DATE/DATE_TIME display derives the existing timezone-aware timestamp filter family; MONEY derives existing raw numeric filters. Do not infer SQL-date/currency/unit transformations from presentation. Date filters require withTimezone: true. Check selected cursor sort/id compatibility before SQL: non-null supported scalar sort, timezone-aware timestamps and non-null UUID id. Valid offset-only mappings remain usable.
- Cursor rows receives cursorValue(table) and returns { item, cursorValue }[]. Select exact database position separately from the public row so microseconds survive JavaScript Date formatting; return only declared items and pagination metadata.

The [list-query regression contract](../../docs/api/regression-checks.md#list-query-contract) owns signatures, endpoint errors, alias/precision/scope checks and real Node/Worker coverage.

Bindings of the [errors](../../docs/coding-standards/general.md#errors) and [logging](../../docs/coding-standards/general.md#logging) standards:

- Services throw semantic `@tenon/exceptions` subclasses. [Error mapping](src/infra/orpc/interceptors/error-mapping.interceptor.ts) normalizes and projects them into `data.tenon`; only internal faults are logged. Procedure and handler boundaries own different failures and record each once. Public messages come from the registry.
- [ERROR_STATUS_MAP](src/infra/orpc/constants/error-status.constants.ts) maps every API-produced code to its HTTP status; [contract coverage](src/infra/orpc/constants/error-status.constants.test.ts) guards declarations. Better Auth presentation codes keep their native protocol. Decode and input validation produce BAD_REQUEST; output and internal validation remain internal faults.
- Log through the shared [JSON logger](src/infra/log/logger.factory.ts) and [request-ID normalizer](src/infra/log/utils/request-id.util.ts); the ID rules are in [API runtime](../../docs/api/runtime.md#request-ids).
- Better Auth retains its native protocol. Its synchronous callback rethrows non-APIError values to the Auth HTTP boundary, logs APIError 5xx once, and leaves expected responses unchanged. Hono context storage owns request association and the recorded marker; already-converted 5xx responses produce status diagnostics without a fabricated error, carrying any raw error the library only logged as `libraryError`. Direct server API calls remain owned by their caller.
- Pass `{ error }` directly to the logger. [describeError](src/infra/log/utils/describe-error.util.ts) selects original message, stack, type, Tenon code/kind and up to five distinct causes; arbitrary properties remain excluded. `child` binds module context. RPC logs use the matched operation, HTTP logs a registered route pattern, and Worker logs a fixed phase.

## Type checking

- [tsconfig.json](tsconfig.json) sets `skipLibCheck` because the locked Better Auth and Drizzle declarations reference optional runtimes and fail under the locked TypeScript version. Application source stays strict. The shared packages check their source and emitted declarations separately in the root gate, with no suppressions or casts to bypass errors.

## Not implemented yet

- Operation-history query procedures; user-management audit writes already persist in `audit_logs`.

## Validation

- Every new or changed procedure gets oRPC integration tests against real PostgreSQL that cover the [API regression checks](../../docs/api/regression-checks.md). Complex service rules may also get direct service tests against the real database.
- Keep the source and built Node entry tests, the Node integration tests and the Miniflare smoke test of the real Vite+ Worker bundle green, including authentication, session and password-hash interoperability. Before deployment, measure Better Auth password-hashing CPU cost in a real Cloudflare test environment; local success does not establish production CPU limits ([deployment guide](../../deploy/README.md)).
- A native Better Auth baseline built without `onAPIError` (to compare responses) also sets `logger: { disabled: true }`; otherwise its fallback log line, which production never reaches, changes output counts.
- Before direct workspace commands, run `pnpm build:packages` after installation or library changes. Selected files: `pnpm --filter api exec vp test run --maxWorkers=4 <path> [more-paths]`, with the test database prerequisite from the root [commands](../../AGENTS.md#commands); follow [test execution](../../docs/coding-standards/testing.md#execution).
