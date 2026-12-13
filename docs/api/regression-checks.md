# API Regression Checks

Required coverage for API behavior: read before changing modules or RPC, authentication, runtime, configuration, logging, database mappings or tests. It defines what must hold; the linked tests are the current implementations. The [testing standard](../coding-standards/testing.md) also applies.

Module checks are in [account](modules/account.md), [user](modules/user.md), [role](modules/role.md), [audit-log](modules/audit-log.md) and [email](modules/email.md); cross-module checks in [list query](list-query.md) and [security events](security-events.md).

## Running

Export `DATABASE_URL` in the calling shell before running `pnpm check` at the root. It selects a PostgreSQL server: each API test run creates, migrates and drops its own `tenon_test_<random>` database. Tests do not migrate or write application tables in the database named by that URL. Node 26's `--run` does not forward `--env-file` values to the script; use exported environment variables or load the file in a Node process that spawns pnpm with `env: process.env`.

[Global setup](../../apps/api/test/global-setup.ts) owns the shared temporary database's lifecycle; the role must be able to create and drop databases. [test/database.ts](../../apps/api/test/database.ts) creates, migrates and drops each temporary database, including after a failed creation. Close the test clients before calling `drop()`. Ordinary `DROP DATABASE` lets PostgreSQL handle background workers without requiring the test role to signal them. A leaked connection that prevents cleanup fails the test. Each test creates unique fixtures and asserts only its own rows; a test file that depends on table-wide state, such as the seed tests, creates its own database on the same server instead. Use the [real test runtime](../../apps/api/test/runtime.ts) to call `app.fetch` and a typed oRPC client through the real HTTP/auth path. The successful session flow creates a user through Better Auth's server API, signs in over HTTP, then calls `account.me` with the returned session.

## Public Demo

[Demo Node tests](../../apps/api/src/demo-node.test.ts) exercise the shared Hono app with PostgreSQL and check that the public Node process refuses invalid configuration. Preserve the classified procedure inventory and direct refusals, including self-service writes that the normal permission policy would allow. Observe separate live cookies across logout and relogin. Check legacy and non-active sessions, that a native or RPC request looks up its session once, and that a new sign-in removes expired Demo sessions while keeping active and non-Demo rows. Check audit and template queries with non-demo rows, and both the initial and repeated seed. Assign an extra non-demo role to a sample user. Both offset and cursor pages must still show the original role only. Filtering by the extra role must give no rows, zero total for offset and null cursors for cursor pagination. [Demo Worker tests](../../apps/api/src/demo-worker.test.ts) use the default Vite+ Worker bundle and verify both valid and missing bindings. The existing Node and Worker suites still exercise the standard runtime separately.

## Request idempotency

[ADR 0004](../adr/0004-request-idempotency.md) owns the decision and accepted limits; [API rules](writes.md#request-idempotency) own implementation. Preserve these checks through the real RPC/PostgreSQL path, plus the focused claim utility tests:

| Case | Required evidence |
| --- | --- |
| Keyed `user.create`, sequential and parallel duplicates | Equal ACKs, one user, one committed record and one success audit. Reuse across `user.create` and `user.setRoles` succeeds with separate procedure-scoped records. |
| Same key, different validated input | `IDEMPOTENCY_KEY_REUSED` / 422, no mutation or rejection audit. Inputs that decode to the same value share the fingerprint. |
| Missing required / malformed key | `BAD_REQUEST` / 400 with `Idempotency-Key` issue path. An optional unkeyed `user.update` still works. Contract tests assert exactly the five required procedures. |
| Business rejection or transaction failure | No retained claim; the next attempt executes again. Rejection audits retain their ordinary semantics. |
| Keyed `user.disable` replay | Original ACK without a second mutation, state-conflict rejection or audit. |
| Account snapshot replay after an intervening change | Current complete account returned for locale/preferences/Profile; no stale patch or rename reapplied. |
| Welcome and reset email replay | Cover `sent`, `failed`, `sending` and absent rows, and a `sending` and a `failed` row that has a delivery event, which replay as sent; no resend and no stored link/internal result. Reset preserves `userId` with and without requested email. Uppercase target UUID still finds the outcome. |
| Router composition | Every implemented leaf has the middleware after its schemas; invalid replay output fails output validation; session and access execute once per request. |
| Worker runtime | A keyed write and replay through the real Miniflare bundle exercise Web Crypto HMAC and the same database result. |

Shared fixtures supply keys only for the five required procedures; optional-key cases pass them explicitly. Existing business-concurrency checks in the [module documents](modules/) describe independent operations (distinct keys, or optional unkeyed calls), not duplicate delivery with one key. Keep concurrent first-password fixtures unkeyed: keyed calls can encounter the accepted actor-row deadlock, whose lock-mode trade-off is documented in the ADR. Admin checks live with [write keys](../admin/write-keys.md#required-tests) and [form submission](../admin/contracts/form-submission.md#6-tests-required).

## Edit versions

[ADR 0005](../adr/0005-edit-versions.md) owns the decision; [API rules](writes.md#edit-versions) own implementation. The [user](../../apps/api/src/modules/user/user-version.router.test.ts) and [role](../../apps/api/src/modules/role/role-version.router.test.ts) version tests and the router tests in the [module documents](modules/) preserve these checks through the real RPC/PostgreSQL path:

| Case | Required evidence |
| --- | --- |
| Stale `role.update`, `user.update`, `user.setRoles` | `EDIT_CONFLICT` (10009, HTTP 409); name, permissions and roles unchanged; one failure audit. The current version succeeds and the next list read shows version + 1. |
| State before version | A stale save of a deleted role or user answers `ROLE_STATE_CONFLICT` / `USER_STATE_CONFLICT`. A current-version assignment selecting a deleted role answers `ROLE_STATE_CONFLICT`. |
| Increments | Each row of the ADR table moves the named versions exactly once, including members actually added/removed and a deleted role's former members; membership leaves the role's version. Sign-in, two-factor enablement, session revocation, password reset and first-password completion leave the user's version. |
| Stale assignment after a role change | Adding or removing the user in a role, or deleting and restoring a role the user had, rejects an assignment opened before it. |
| Created user | Its list row carries `INITIAL_EDIT_VERSION`; after a change, an assignment sent with the constant is rejected. |
| Two administrators, same version | With held role locks, exactly one keyed update commits and the other gets `EDIT_CONFLICT`; sequential versions queued behind the lock both apply in lock order. |
| Keyed retry after success | The original ACK, no second write or audit, the version moved once. |
| Shared member, concurrent additions | Two `addMembers` on different roles sharing a user both complete (member locks `FOR UPDATE`). |
| Role deletion against assignment | Neither order deadlocks or fails internally; a member added during the deletion's lock wait makes it answer `EDIT_CONFLICT`, repeating it succeeds, and a deleted role keeps no membership. |
| Undo of a deletion | `user.delete` and `role.delete` return the version they wrote, also on keyed replay. `user.undoDelete` / `role.undoDelete` with that version restore the record with exactly the grants the deletion removed and move the version once; after a restore it answers `USER_STATE_CONFLICT` / `ROLE_STATE_CONFLICT`, after a later deletion `EDIT_CONFLICT`, for another actor or a deletion without a record `FORBIDDEN`, and for a grant that can no longer be given back (a removed role or former member deleted since) its state conflict. Every rejection leaves the record, its grants and the members' versions unchanged with one failure audit. The [user](../../apps/api/src/modules/user/user-undo-delete.router.test.ts) and [role](../../apps/api/src/modules/role/role-undo-delete.router.test.ts) undo tests hold this evidence. |

## Required behavior

Every new or changed procedure requires integration tests through oRPC against real PostgreSQL, without ORM mocks, covering the API-operation cases in the testing standard.

| Condition | Required result |
| --- | --- |
| Replaced native profile/session/passkey paths, including normalized variants | 404 before native handling; user/preferences/sessions/passkeys unchanged |
| Sign-out completed | The formerly valid cookie is rejected with `UNAUTHORIZED` |
| Concurrent development localhost ports | With independent databases, a common secret and a browser-style host/path/name cookie jar, signing in or out at the second port preserves the first port's session and actor; a brand change saves and survives a fresh login. Single-origin saves still work; test/production cookie names remain unchanged |
| Unexpected backend failure, including a non-Error HTTP throw | `INTERNAL_SERVER_ERROR` DTO with codeNumber 10007 and the response request ID; one diagnostic with original message/stack and bounded causes, without a request snapshot or arbitrary exception data |
| Missing, empty or invalid request ID | Generated UUID shared by DTO, logs and response, including Worker initialization failure; valid IDs preserved; concurrent requests never exchange IDs |
| Valid, missing or invalid `traceparent` | A valid header's trace ID is the `trace_id` of every line for the request; a missing, uppercase, all-zero, `ff`-version or malformed header gets one generated 32-hex `trace_id`, shared by the Worker entry's and the app's lines. An email sent for the request logs its `requestId` and `trace_id`. Request ID, response header and DTO unchanged |
| Any request that reaches the app | Exactly one `Request completed` info line with method, status, numeric `durationMs`, the RPC procedure name or a registered route pattern (`/*` when unmatched), `userId` for an RPC with a signed-in actor and `ipPrefix` when the trusted IP header holds one address, on Node and workerd; no raw path, query string, token, body, User-Agent or full IP |
| Unconfigured authentication-secret example | Configuration validation fails; malformed-secret diagnostics do not echo secret values |
| GET RPC | 405 with `Allow: POST` and METHOD_NOT_ALLOWED DTO (10006) |
| Body over 1 MiB on any path, with or without Content-Length | 413 PAYLOAD_TOO_LARGE DTO (10010) before a handler buffers it; exactly 1 MiB passes |
| Malformed RPC body | BAD_REQUEST DTO (10005), including decoding before procedure invocation |
| Invalid request input | BAD_REQUEST with only path, registered rule and constrained params; no raw validator issue/input/message |
| Output or internal validation failure | Internal DTO and one original diagnostic; invalid output records remain excluded |
| Non-RPC unknown path | NOT_FOUND DTO (10003) |
| Auth raw exception or callback APIError 5xx | One diagnostic with the original error and cause, associated with the correct request under concurrency; no additional vendor console output |
| Auth endpoint-preconverted 5xx | One response-only diagnostic with status, request ID, matched route and fixed phase; no invented error or stack |
| Auth failure that Better Auth only gives its logger, such as a database error in getSession | The raw error and cause appear as `libraryError` in the request's single record (Auth or RPC); a request that still succeeds gets one `auth.library` record; text-only library messages for expected 4xx stay quiet |
| Auth initialization or onRequest failure | Empty-body native 500; one correlated diagnostic |
| Auth 400 / 403 / 429, cookies and 302 | Native status, status text, body and headers remain identical, including retry headers and multiple cookies; expected results are not logged |
| Better Auth admin HTTP paths, including normalized variants | 404 even with an admin session |
| Public sign-up attempt | No user is created |
| Sign-in with an unknown email, or a wrong password in any account state | 401 `INVALID_EMAIL_OR_PASSWORD`; no session |
| Correct password, active or pending account | Session created; the account reports `isPasswordSetupRequired` |
| Correct password, disabled account | 403 `ACCOUNT_DISABLED`; no session or cookie |
| Correct password, soft-deleted account, disabled or not | The wrong-password 401; no session or cookie |
| Native self-service user update | 404; protected fields and preferences unchanged |
| Existing session after the account is disabled or soft-deleted | Every non-public procedure: 403 `ACCOUNT_DISABLED`, or 401 `UNAUTHORIZED` when soft-deleted, which outranks disabled and pending; public procedures still answer |
| Policy against account state | Every cell of the `checkAccess` table; only the two initialization policies allow pending setup, without bypassing absent/deleted/disabled state or declared authorization |
| Missing, malformed or unknown access declaration | Implemented-policy coverage failure and runtime denial even for super administrators; empty grants authorize no permission key |
| Declared RPC error code | An HTTP error status in `ERROR_STATUS_MAP`, never the handler's default 500 |
| Password reset with an email provider | Active and pending accounts receive `auth.password-reset` copy in their saved locale (English when no preference row exists), with a working one-hour link and no initial password. Reset changes the password, revokes every session, clears pending setup and deletes remaining reset links for that user; other users and verification purposes survive |
| Forgot-password response and delivery limits | Existing, unknown, disabled, deleted and pending accounts get the same native response; disabled/deleted targets receive no message. The sender skips the second delivery within 60 seconds and the sixth within an hour, sequentially and concurrently, without changing that response |
| Tenon-issued password link | Better Auth accepts the stored token through `/reset-password/:token` and `resetPassword`, including a public base URL with a trailing slash; its reset hook completes setup, revokes sessions and invalidates older reset links |
| No email provider | Reset request answers `RESET_PASSWORD_DISABLED` and stores no token; `getSignInOptions` reports `canResetPassword: false` and `canUseEmailCode: false`. A link issued while a provider was configured still resets the password, revoking every session and clearing pending setup |
| Log email provider while `APP_ENV` is `production` or unset | Configuration validation fails |
| Super-administrator seed | Exactly one super administrator, pending setup, and exit 0. A second run, a taken email, a password outside 8–128 characters or a missing or invalid variable exits 1 naming the cause, with no changes |
| Exhausted auth rate limit | 429 with a finite positive retry delay; timestamps persist, expired windows reset and subsequent requests increment correctly. A fourth sign-in within 10 s from one IP is limited even with the right password and creates no session |

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [account-access.util.test.ts](../../apps/api/src/infra/auth/utils/account-access.util.test.ts) and [permission.util.test.ts](../../apps/api/src/infra/auth/utils/permission.util.test.ts) | Target-only session/reset-token revocation, outer rollback and fresh super-admin grants |
| [access.util.test.ts](../../apps/api/src/infra/auth/utils/access.util.test.ts), [orpc.base.test.ts](../../apps/api/src/infra/orpc/orpc.base.test.ts) and [error-status.constants.test.ts](../../apps/api/src/infra/orpc/constants/error-status.constants.test.ts) | Pure policy/state decisions, fresh-session/grant middleware and an HTTP status for every declared error code |
| [app.test.ts](../../apps/api/src/app.test.ts) and [Worker tests](../../apps/api/src/worker.test.ts) | Valid/invalid request IDs, matched routes/fixed phases, original diagnostic text, public DTOs, excluded request snapshots and invalid output data |
| [app.test.ts](../../apps/api/src/app.test.ts) and [Worker trace tests](../../apps/api/src/worker-trace.test.ts) | Valid/invalid `traceparent` handling on every request line, the Worker's forwarded trace ID, the access line's fields and absent raw data, and an email's request and trace IDs |
| [trace-context.util.test.ts](../../apps/api/src/infra/log/utils/trace-context.util.test.ts) and [ip-prefix.util.test.ts](../../apps/api/src/infra/log/utils/ip-prefix.util.test.ts) | W3C `traceparent` acceptance and rejection; `/24`, `/48` and IPv4-mapped prefixes and `undefined` for anything but one address |
| [describe-error.util.test.ts](../../apps/api/src/infra/log/utils/describe-error.util.test.ts) | Original message/stack, five-cause bound, cyclic cause termination and exclusion of arbitrary metadata |
| [config.loader.test.ts](../../apps/api/src/infra/config/config.loader.test.ts) | Validated configuration without echoing malformed secret values; production default and the log email provider's rejection there |
| [password.util.test.ts](../../apps/api/src/infra/auth/utils/password.util.test.ts) | Only one of two concurrent first-password completions succeeds; transactional credential creation/reset, real login and rollback |
| [logger.factory.test.ts](../../apps/api/src/infra/log/logger.factory.test.ts) | Single-line JSON, child context, `trace_id` from context or child binding, level filtering, error serialization and harmless sink failure |
| [email-sender.factory.test.ts](../../apps/api/src/infra/email/email-sender.factory.test.ts) | One JSON log line per message with the log provider; no provider when unset |
| [orpc.router.test.ts](../../apps/api/src/modules/orpc.router.test.ts) | Forty paths, twelve user handlers, eight role handlers, the one audit-log handler, the five email handlers and their access values. Hidden contracts can appear without handlers: check both. Review still verifies metadata is declared once |
| [auth-error.util.test.ts](../../apps/api/src/infra/auth/utils/auth-error.util.test.ts) | Real Auth/app response baseline, synchronous callback ownership, original error/cause identity, concurrent request isolation, preconverted responses and initialization/onRequest failures |
| [auth.factory.test.ts](../../apps/api/src/infra/auth/auth.factory.test.ts) | Physical schema, database-generated IDs and real rate-limit timestamp comparisons, updates and resets; the sign-in outcome per account state, the sign-in rate limit, protected account-state fields and password reset with and without a provider |
| [super-admin.seed.test.ts](../../apps/api/src/infra/auth/seeds/super-admin.seed.test.ts) and [the seed entry test](../../apps/api/src/seed-super-admin.test.ts) | Seed creation and each refusal without changes; the command's exit codes and messages, each in its own database |
| [node.test.ts](../../apps/api/src/node.test.ts) | Source and built ESM entries retain startup/listener/process diagnostics and repeated-signal shutdown; real HTTP health, database authentication, session interoperability and sign-out pass for both; built diagnostics map to original source |
| [worker.test.ts](../../apps/api/src/worker.test.ts) | Real Vite+ Worker modules on workerd: health, sign-in, typed RPC, language, a preference save and role grants read back by Node, user create/list/reset/disable/enable with their audits in a target-scoped `auditLog.list` cursor page; Node↔Worker credentials/sessions; concurrent DTO/header/log correlation and config errors with valid and generated request IDs captured from workerd. A fixture bundle with the real app/auth factory and public SDK hooks also verifies native Auth responses and concurrent observation |

## Access policy contract

### 1. Scope and trigger

Shared policies govern all implemented RPC operations. The oRPC adapter resolves fresh request state; pure access checking separates authentication/account lifecycle from business privileges. Object rules remain in services.

### 2. Signatures

- `checkAccess(policy: unknown, { state: UserStatus | null, permissions: readonly Permission[], isSuperAdmin: boolean })` in [access.util.ts](../../apps/api/src/infra/auth/utils/access.util.ts) returns `ACCESS_ALLOWED` or an existing access-error code.
- `hasPermission(ability, permission)` and `isAuthorized({ ability, isSuperAdmin }, authorization)` are shared CASL predicates. NONE concerns privileges only; SUPER_ADMIN requires the flag.
- Module constants declare `ACCOUNT_POLICIES`, `USER_POLICIES`, `ROLE_POLICIES` and `AUDIT_LOG_POLICIES`. Contracts reference them once through root-exported `access` / `getAccess`.

### 3. Contracts

Explicit public policies contain only `public: true`. Protected policies require `authorization` and may set `public: false` / `allowPendingPasswordSetup`. The strict schema rejects unknown fields, unknown authorization and public/protected mixtures, including own undefined protected fields on public objects. Missing policy is never the default protected policy.

Only account.me and completePasswordSetup permit pending setup; preferences/locale require a completed account with authorization NONE. USER_STATUS preserves the four wire states. The catalog holds nine keys, including `auditLog.read`; sentinel requirements are not grantable role permissions. Pure permissions/policies/schema entries load without oRPC/Hono. No payload, error number, environment key or DB migration is added.

### 4. Validation and error matrix

| Condition | Result |
| --- | --- |
| Valid explicit public policy | Allow regardless of actor state |
| Protected/malformed policy with missing session or deleted actor | UNAUTHORIZED, 401 |
| Disabled actor | ACCOUNT_DISABLED, 403 |
| Pending actor without a valid setup exception | PASSWORD_SETUP_REQUIRED, 403 |
| Eligible actor with missing/malformed/unknown policy or denied authorization | FORBIDDEN, 403 |
| Ordinary actor with all catalog grants requesting SUPER_ADMIN | FORBIDDEN, 403 |
| Valid setup exception with a separate denied authorization requirement | FORBIDDEN; setup allowance grants no privilege |

### 5. Good, base and bad cases

Good: a pending account reads itself and completes setup, keeping the calling session while revoking other sessions. Base: an active account accesses a NONE operation without grants. Bad: a super administrator with malformed metadata is rejected; role grants cannot bypass disabled/pending state.

### 6. Required tests

Preserve the pure decision/state/grant matrices and malformed-policy cases in [access tests](../../apps/api/src/infra/auth/utils/access.util.test.ts), fresh context/cookies in [oRPC base tests](../../apps/api/src/infra/orpc/orpc.base.test.ts), and actual implemented-operation coverage with exactly two setup exceptions. Schema and packed-consumer checks establish strict typing and transport-free imports. [Worker tests](../../apps/api/src/worker.test.ts) directly execute pending reads and password completion inside workerd, retaining cross-runtime session/password checks; business denial is runtime-independent and stays in the router access tables.

### 7. Wrong and correct

Wrong: infer public access from a missing declaration, treat NONE as anonymous access, or authorize a full-grant ordinary account as a super administrator. Correct: validate the policy, apply account-state precedence, then check its explicit authorization against fresh server-owned grants.

## Worker smoke test

Keep both the Node integration tests and the real bundled Worker smoke test green. The [Worker setup](../../apps/api/src/worker.test.ts) uses `convertV4MiniflareOptions({ rootPath: join(bundleDirectory, "worker"), ... })` so Miniflare resolves the temporary Vite output inside its Worker module root. The test build fixture enumerates the entry first and all emitted ESM chunks because Miniflare 5's v4 converter does not discover imports from `scriptPath`. Both the production entry and Auth observation fixture use the Cloudflare Vite plugin. Follow that setup when diagnosing a bare workerd internal error; Hyperdrive emulation also requires a password in the database URL.

## Shared exceptions

The exceptions package tests enforce registry key/code identity, unique numbers in domain ranges, constructor kind restrictions, and validated public projection. Public DTOs exclude internal text, cause and stack; invalid public data becomes an internal fault. RPC tests retain independent wire-code/number assertions for operation-specific failures such as PASSWORD_REUSED (422, 20001). The schema is shared by contracts, API and Admin, so package-only checks do not establish consumer or runtime compatibility.

## Cross-workspace checks

For browser startup, cached/unauthorized/error/shell behavior and public-client type inference, also follow [Admin validation](../../apps/admin/AGENTS.md#validation). A real browser startup check must observe the initial account RPC before application rendering; shell prerendering must make no API request. Preserve [empty-grant ability denial](../../packages/contracts/src/permissions/ability.factory.test.ts) when authorization contracts change. Finish code changes with root `pnpm check`; local tests and dry runs do not substitute for deployment verification.
