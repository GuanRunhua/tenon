# API Regression Checks

Required coverage for API behavior: read before changing modules or RPC, authentication, runtime, configuration, logging, database mappings or tests. It defines what must hold; the linked tests are the current implementations. The [testing standard](../coding-standards/testing.md) also applies.

## Running

Export `DATABASE_URL` in the calling shell before running `pnpm check` at the root. It selects a PostgreSQL server: each API test run creates, migrates and drops its own `tenon_test_<random>` database. Tests do not migrate or write application tables in the database named by that URL. Node 26's `--run` does not forward `--env-file` values to the script; use exported environment variables or load the file in a Node process that spawns pnpm with `env: process.env`.

[Global setup](../../apps/api/test/global-setup.ts) owns the shared temporary database's lifecycle; the role must be able to create and drop databases. [test/database.ts](../../apps/api/test/database.ts) creates, migrates and drops each temporary database, including after a failed creation. Each test creates unique fixtures and asserts only its own rows; a test file that depends on table-wide state, such as the seed tests, creates its own database on the same server instead. Use the [real test runtime](../../apps/api/test/runtime.ts) to call `app.fetch` and a typed oRPC client through the real HTTP/auth path. The successful session flow creates a user through Better Auth's server API, signs in over HTTP, then calls `account.me` with the returned session.

## Request idempotency

[ADR 0004](../adr/0004-request-idempotency.md) owns the decision and accepted limits; [API rules](../../apps/api/AGENTS.md#request-idempotency) own implementation. Preserve these checks through the real RPC/PostgreSQL path, plus the focused claim utility tests:

| Case | Required evidence |
| --- | --- |
| Keyed `user.create`, sequential and parallel duplicates | Equal ACKs, one user, one committed record and one success audit. Reuse across `user.create` and `user.setRoles` succeeds with separate procedure-scoped records. |
| Same key, different validated input | `IDEMPOTENCY_KEY_REUSED` / 422, no mutation or rejection audit. Inputs that decode to the same value share the fingerprint. |
| Missing required / malformed key | `BAD_REQUEST` / 400 with `Idempotency-Key` issue path. An optional unkeyed `user.update` still works. Contract tests assert exactly the four required procedures. |
| Business rejection or transaction failure | No retained claim; the next attempt executes again. Rejection audits retain their ordinary semantics. |
| Keyed `user.disable` replay | Original ACK without a second mutation, state-conflict rejection or audit. |
| Account snapshot replay after an intervening change | Current complete account returned for locale/preferences/Profile; no stale patch or rename reapplied. |
| Welcome and reset email replay | Cover `sent`, `failed`, `sending` and absent rows, and a `sending` and a `failed` row that has a delivery event, which replay as sent; no resend and no stored link/internal result. Reset preserves `userId` with and without requested email. Uppercase target UUID still finds the outcome. |
| Router composition | Every implemented leaf has the middleware after its schemas; invalid replay output fails output validation; session and access execute once per request. |
| Worker runtime | A keyed write and replay through the real Miniflare bundle exercise Web Crypto HMAC and the same database result. |

Shared fixtures supply keys only for the four required procedures; optional-key cases pass them explicitly. Existing business-concurrency checks below describe independent operations (distinct keys, or optional unkeyed calls), not duplicate delivery with one key. Keep concurrent first-password fixtures unkeyed: keyed calls can encounter the accepted actor-row deadlock, whose lock-mode trade-off is documented in the ADR. Admin checks live with [management actions](../admin/write-keys.md#required-tests) and [form submission](../admin/contracts/form-submission.md#6-tests-required).

## Edit versions

[ADR 0005](../adr/0005-edit-versions.md) owns the decision; [API rules](../../apps/api/AGENTS.md#edit-versions) own implementation. The [user](../../apps/api/src/modules/user/user-version.router.test.ts) and [role](../../apps/api/src/modules/role/role-version.router.test.ts) version tests and the router tests below preserve these checks through the real RPC/PostgreSQL path:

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

## Required behavior

Every new or changed procedure requires integration tests through oRPC against real PostgreSQL, without ORM mocks, covering the API-operation cases in the testing standard.

In the current [account contract](../../packages/contracts/src/modules/account/account.contract.ts), `account.me` accepts no input and returns exactly `{ id, email, name, isPasswordSetupRequired, isSuperAdmin, lastSignInAt, locale, preferences, permissions }`; its [service](../../apps/api/src/modules/account/services/account.service.ts) consumes `DbExecutor` and the resolved actor. `account.updateLocale` requires full authentication, accepts only `{ locale: "en" | "zh-CN" }` and returns the same complete account shape. `preferences` contains raw themeMode, themePreset, nested tokens/components, completed layout and sparse personal Form overrides. `account.updatePreferences` also requires full authentication and returns that complete shape after an atomic partial update. Preserve the following applicable cases:

| Condition | Required result |
| --- | --- |
| Signed-in `account.me` | Exactly the contract fields; session middleware runs once and refreshed cookies reach the response |
| Account without a preference row | English, system theme, default blue and completed layout defaults; reading does not create a preference row |
| Account permissions | All catalog keys for a super administrator; the union of non-deleted roles for an ordinary account, ignoring retired stored keys. Changing the super-admin flag changes the next response and permission decision with the same cookie |
| `updateLocale` | Only the actor's preference changes; first save inserts, repeated or concurrent first saves keep one row, and a second session reads it. Another account and authentication user fields, including `updated_at`, stay unchanged |
| Rejected `updateLocale` | No session: `UNAUTHORIZED`; pending setup: `PASSWORD_SETUP_REQUIRED`; invalid language, missing language or a target `userId`: `BAD_REQUEST`; no preference is written |
| Physical preference constraints | UUIDv7 primary key, default English, required supported locale, unique user foreign key and cascading deletion, with timezone-aware timestamps |
| `updatePreferences` | Updates only the actor's submitted fields; JSONB layout merges atomically; parallel first saves keep one row; a second session and the other runtime read back saved values. Language and other layout fields survive |
| Rejected `updatePreferences` | Missing session, pending setup, disabled/deleted account, target userId, unknown fields, empty patch/layout, invalid hex/mode/style or width outside the integer range/step cannot write preferences |
| Appearance constraints | Canonical preferences JSONB is NOT NULL with object and required non-null nested mode/primary checks; database defaults supply system/default blue. Other current sparse leaves use the documented contract-default exception |
| Preference response under interleaving | Both language and appearance writes return the complete preference columns from their own write, preserving the other fields and authentication user records |
| Stored layout projection | Unknown stored keys are omitted from responses without blocking reads or later language/appearance saves; valid known fields and stored unknown keys survive patches. Invalid known fields still fail validation |
| Replaced native profile/session/passkey paths, including normalized variants | 404 before native handling; user/preferences/sessions/passkeys unchanged |
| No session | `UNAUTHORIZED`; Admin resolves the absent session to `me: null` |
| Sign-out completed | The formerly valid cookie is rejected with `UNAUTHORIZED` |
| Concurrent development localhost ports | With independent databases, a common secret and a browser-style host/path/name cookie jar, signing in or out at the second port preserves the first port's session and actor; a brand change saves and survives a fresh login. Single-origin saves still work; test/production cookie names remain unchanged |
| Unexpected `me` or `signInOptions` input | `BAD_REQUEST` |
| Unexpected backend failure, including a non-Error HTTP throw | `INTERNAL_SERVER_ERROR` DTO with codeNumber 10007 and the response request ID; one diagnostic with original message/stack and bounded causes, without a request snapshot or arbitrary exception data |
| Missing, empty or invalid request ID | Generated UUID shared by DTO, logs and response, including Worker initialization failure; valid IDs preserved; concurrent requests never exchange IDs |
| Unconfigured authentication-secret example | Configuration validation fails; malformed-secret diagnostics do not echo secret values |
| GET RPC | 405 with `Allow: POST` and METHOD_NOT_ALLOWED DTO (10006) |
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
| `completePasswordSetup` on a pending account | No longer pending; the calling session stays and other sessions are revoked; the new password signs in and the initial one fails |
| Concurrent `completePasswordSetup` calls | Exactly one succeeds and its password is stored; a completion after setup ended changes nothing |
| Rejected `completePasswordSetup` | Account unchanged. Current password: 422 `PASSWORD_REUSED`; not pending: 409 `PASSWORD_SETUP_NOT_REQUIRED`; no session: 401; outside 8–128 characters: 400 `BAD_REQUEST`, with both limits accepted |
| Password reset with an email provider | Active and pending accounts receive `auth.password-reset` copy in their saved locale (English when no preference row exists), with a working one-hour link and no initial password. Reset changes the password, revokes every session, clears pending setup and deletes remaining reset links for that user; other users and verification purposes survive |
| Forgot-password response and delivery limits | Existing, unknown, disabled, deleted and pending accounts get the same native response; disabled/deleted targets receive no message. The sender skips the second delivery within 60 seconds and the sixth within an hour, sequentially and concurrently, without changing that response |
| Tenon-issued password link | Better Auth accepts the stored token through `/reset-password/:token` and `resetPassword`, including a public base URL with a trailing slash; its reset hook completes setup, revokes sessions and invalidates older reset links |
| No email provider | Reset request answers `RESET_PASSWORD_DISABLED` and stores no token; `signInOptions` reports `canResetPassword: false` and `canUseEmailCode: false`. A link issued while a provider was configured still resets the password, revoking every session and clearing pending setup |
| Log email provider while `APP_ENV` is `production` or unset | Configuration validation fails |
| Super-administrator seed | Exactly one super administrator, pending setup, and exit 0. A second run, a taken email, a password outside 8–128 characters or a missing or invalid variable exits 1 naming the cause, with no changes |
| Exhausted auth rate limit | 429 with a finite positive retry delay; timestamps persist, expired windows reset and subsequent requests increment correctly. A fourth sign-in within 10 s from one IP is limited even with the right password and creates no session |

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [account.router.test.ts](../../apps/api/src/modules/account/account.router.test.ts) | Output fields, one session lookup, refreshed cookie, sign-out revocation, input rejection, errors/logging, blocked admin paths and sign-up; first-password setup, per-request account state with HTTP statuses, and sign-in options |
| [user.router.test.ts](../../apps/api/src/modules/user/user.router.test.ts) | All eleven procedures and the user-management cases below: access, outputs, states, concurrency, credentials, revocation, email and audit |
| [audit-log.service.test.ts](../../apps/api/src/modules/audit-log/services/audit-log.service.test.ts) and [audit-log.table.test.ts](../../apps/api/src/infra/db/schema/audit-log.table.test.ts) | Audit atomicity, rejection/fault classification, insert failures and table constraints |
| [audit-log.router.test.ts](../../apps/api/src/modules/audit-log/audit-log.router.test.ts) | The [operation-log query contract](#operation-log-query-contract): access without read audits, rejected inputs, cursor walks, filters, actor reference, keyword, `targetId` scope, read-time names and tolerant historical details |
| [list-query.base.test.ts](../../apps/api/src/infra/list-query/list-query.base.test.ts) | The [list-query contract](#list-query-contract), including related keyword fields on core and aliased queries and REFERENCE mappings/operators |
| [account-access.util.test.ts](../../apps/api/src/infra/auth/utils/account-access.util.test.ts) and [permission.util.test.ts](../../apps/api/src/infra/auth/utils/permission.util.test.ts) | Target-only session/reset-token revocation, outer rollback and fresh super-admin grants |
| [access.util.test.ts](../../apps/api/src/infra/auth/utils/access.util.test.ts), [orpc.base.test.ts](../../apps/api/src/infra/orpc/orpc.base.test.ts) and [error-status.constants.test.ts](../../apps/api/src/infra/orpc/constants/error-status.constants.test.ts) | Pure policy/state decisions, fresh-session/grant middleware and an HTTP status for every declared error code |
| [app.test.ts](../../apps/api/src/app.test.ts) and [Worker tests](../../apps/api/src/worker.test.ts) | Valid/invalid request IDs, matched routes/fixed phases, original diagnostic text, public DTOs, excluded request snapshots and invalid output data |
| [describe-error.util.test.ts](../../apps/api/src/infra/log/utils/describe-error.util.test.ts) | Original message/stack, five-cause bound, cyclic cause termination and exclusion of arbitrary metadata |
| [config.loader.test.ts](../../apps/api/src/infra/config/config.loader.test.ts) | Validated configuration without echoing malformed secret values; production default and the log email provider's rejection there |
| [password.util.test.ts](../../apps/api/src/infra/auth/utils/password.util.test.ts) | Only one of two concurrent first-password completions succeeds; transactional credential creation/reset, real login and rollback |
| [logger.factory.test.ts](../../apps/api/src/infra/log/logger.factory.test.ts) | Single-line JSON, child context, level filtering, error serialization and harmless sink failure |
| [email-sender.factory.test.ts](../../apps/api/src/infra/email/email-sender.factory.test.ts) | One JSON log line per message with the log provider; no provider when unset |
| [orpc.router.test.ts](../../apps/api/src/modules/orpc.router.test.ts) | Thirty-four paths, eleven user handlers, seven role handlers, the one audit-log handler, the one email handler and their access values. Hidden contracts can appear without handlers: check both. Review still verifies metadata is declared once |
| [auth-error.util.test.ts](../../apps/api/src/infra/auth/utils/auth-error.util.test.ts) | Real Auth/app response baseline, synchronous callback ownership, original error/cause identity, concurrent request isolation, preconverted responses and initialization/onRequest failures |
| [auth.factory.test.ts](../../apps/api/src/infra/auth/auth.factory.test.ts) | Physical schema, database-generated IDs and real rate-limit timestamp comparisons, updates and resets; the sign-in outcome per account state, the sign-in rate limit, protected account-state fields and password reset with and without a provider |
| [account.table.test.ts](../../apps/api/src/infra/db/schema/account.table.test.ts) | Preference defaults, CHECK/NOT NULL/unique/foreign-key constraints and cascading deletion against PostgreSQL |
| [super-admin.seed.test.ts](../../apps/api/src/infra/auth/seeds/super-admin.seed.test.ts) and [the seed entry test](../../apps/api/src/seed-super-admin.test.ts) | Seed creation and each refusal without changes; the command's exit codes and messages, each in its own database |
| [node.test.ts](../../apps/api/src/node.test.ts) | Source and built ESM entries retain startup/listener/process diagnostics and repeated-signal shutdown; real HTTP health, database authentication, session interoperability and sign-out pass for both; built diagnostics map to original source |
| [worker.test.ts](../../apps/api/src/worker.test.ts) | Real Vite+ Worker modules on workerd: health, sign-in, typed RPC, language, a preference save and role grants read back by Node, user create/list/reset/disable/enable with their audits in a target-scoped `auditLog.list` cursor page; Node↔Worker credentials/sessions; concurrent DTO/header/log correlation and config errors with valid and generated request IDs captured from workerd. A fixture bundle with the real app/auth factory and public SDK hooks also verifies native Auth responses and concurrent observation |

## Access policy contract

### 1. Scope and trigger

Shared policies govern all implemented RPC operations. The oRPC adapter resolves fresh request state; pure access checking separates authentication/account lifecycle from business privileges. Object rules remain in services.

### 2. Signatures

- `checkAccess(policy: unknown, { state: AccountState | null, permissions: readonly Permission[], isSuperAdmin: boolean })` in [access.util.ts](../../apps/api/src/infra/auth/utils/access.util.ts) returns `ACCESS_ALLOWED` or an existing access-error code.
- `hasPermission(ability, permission)` and `isAuthorized({ ability, isSuperAdmin }, authorization)` are shared CASL predicates. NONE concerns privileges only; SUPER_ADMIN requires the flag.
- Module constants declare `ACCOUNT_POLICIES`, `USER_POLICIES`, `ROLE_POLICIES` and `AUDIT_LOG_POLICIES`. Contracts reference them once through root-exported `access` / `getAccess`.

### 3. Contracts

Explicit public policies contain only `public: true`. Protected policies require `authorization` and may set `public: false` / `allowPendingPasswordSetup`. The strict schema rejects unknown fields, unknown authorization and public/protected mixtures, including own undefined protected fields on public objects. Missing policy is never the default protected policy.

Only account.me and completePasswordSetup permit pending setup; preferences/locale require a completed account with authorization NONE. USER_STATUS preserves the four wire states. The catalog holds eight keys, including `auditLog.read`; sentinel requirements are not grantable role permissions. Pure permissions/policies/schema entries load without oRPC/Hono. No payload, error number, environment key or DB migration is added.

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

## Account language contract

### Scope

Use these checks when changing account preferences, language selection or the authentication actions that refresh current-user data. The [Admin guide](../../apps/admin/AGENTS.md#internationalization) owns the browser lifecycle.

### Signatures

`account.me()` reads the signed-in account; `account.updateLocale({ locale })` requires full authentication. The account service owns `user_preferences`, with one optional row per user enforced by a unique foreign key.

### Request and response

The only accepted input field is `locale`, either `en` or `zh-CN`. Both operations return exactly `{ id, email, name, isPasswordSetupRequired, isSuperAdmin, lastSignInAt, locale, preferences, permissions }`. No new environment variable is required. Release the migration before API, then Admin.

### Validation and errors

The preference rows in [Required behavior](#required-behavior) define input, access and physical database failures. Only `UNAUTHORIZED` becomes an anonymous Admin context; other account-load failures remain route errors. A failed save preserves the previous language and shows a translated error.

### Good, base and bad cases

- Good: save `zh-CN`, then read it from a separate authenticated session.
- Base: an account without a preference row returns `en` without creating a row.
- Bad: passing a target `userId` is rejected without changing either account.

### Tests

Keep the account RPC, physical-table, Worker and Admin router tests linked above. Browser checks cover keyboard selection, a delayed or failed save, refresh, a new session, sign-out memory and blocked storage; observe `html.lang` and hydration errors as well as visible text.

### Wrong versus correct

Invalidating the static `account.me` query alone leaves stale language data. After a successful save, replace its data with the complete mutation response, then await `router.invalidate()` so the layout applies that account language. Authentication actions must likewise remove or replace the old account data before rerunning the layout.

## User-management and audit contract

### Scope

Apply these checks to `user.*`, the shared object-operation matrix, administrative credentials/access revocation and audit writes. Reading the records follows the [operation-log query contract](#operation-log-query-contract). Apply the additive `audit_logs` migration before API, then Admin; application rollback retains the table and records.

### Signatures

| RPC                            | Permission           | Input                                      |
| ------------------------------ | -------------------- | ------------------------------------------ |
| `user.list`                    | `user.read`          | `userSearchConfig.input`                   |
| `user.create`                  | `user.create`        | `{ name, email, password }`                |
| `user.update`                  | `user.update`        | `{ userId, name, version }`                |
| `user.disable` / `user.enable` | `user.disable`       | `{ userId }`                               |
| `user.revokeSessions`          | `user.disable`       | `{ userId }`                               |
| `user.delete` / `user.restore` | `user.delete`        | `{ userId }`                               |
| `user.resetPassword`           | `user.resetPassword` | `{ userId, newPassword, sendPasswordResetEmail? }` |
| `user.setRoles`                | `super-admin`        | `{ userId, roleIds, version }`             |
| `user.sendWelcomeEmail`          | `user.create`        | `{ userId }`                               |

Writes return exactly `{ userId }`, except reset adds `passwordResetEmail: "sent" | "failed"` when email was requested. Shared target decisions use `getUserOperationRejection({ id, status, isSuperAdmin, lastSignInAt }, actorId, operation)`, returning `null` or an existing registry rejection definition. The compatible `getAllowedUserOperations` facade derives the ordered menu allow-list from the same decision. API services create and throw matching semantic exceptions inside the locked audited callback; provider readiness stays API-owned. `runAuditedOperation(db, request, metadata, operation)` owns the transaction and audit; `operation(tx)` returns `{ result, changes, targetId?, details? }`. Create/reset hash beforehand. Email checks stay inside; target writes lock before checking and mutating.

`runAuditedOperation<Result, Changes, Details, FailureDetails>` carries payload types through its callback and metadata. [User audit types](../../apps/api/src/modules/user/types/user-audit.types.ts) specialize these records with field whitelists. Callbacks declare `UserAuditedOperationResult`; metadata literals satisfy `UserAuditOperationMetadata`. Generic inference alone does not restrict fields.

`audit_logs` has database UUIDv7 IDs and timezone-aware `occurred_at`. Its actor FK uses RESTRICT; polymorphic `target_id` has no FK. CHECKs restrict outcomes to success/failure, requiring `error_code` only for failure.

### Request and response

- Strict write schemas reject extra fields. Names are trimmed to 1–100 characters, emails trimmed and lowercased, passwords 8–128 characters, and IDs UUIDs. Creation accepts no email choice or role IDs; reset alone accepts `sendPasswordResetEmail`, defaulting to false. Created accounts are ordinary, pending setup, with English resolved from the absent preference row.
- The list defaults to offset and also accepts explicit cursor requests, with default20/max100 size, default `-createdAt` and `name`/`createdAt`/`lastSignInAt` sorts plus matching-direction ID ties. Keyword covers name/email literally and case-insensitively; field expressions cover name/email/status/twoFactorEnabled/createdAt/lastSignInAt, including null/not-null and instant ranges for last sign-in. Derived status uses deleted > disabled > pending > active precedence. Default scope excludes deleted; positive status equality/membership selecting deleted expands it before evaluating the entire expression, while negative predicates alone do not. Scope applies identically to count/rows/retries/cursor existence. Output remains `{ items, pagination }` with exactly `{ id, name, email, status, isSuperAdmin, roles, createdAt, lastSignInAt, twoFactorEnabled, version }` per item; createdAt is ISO and lastSignInAt is ISO or null. Last-sign-in NULL sorts oldest in both modes; private cursor positions stay outside items. `roles` contains only live `{ id, key, name }` summaries ordered by key, with complete validated locale maps in both pagination modes. The independent scalar UUID `roles` input selects members of one live role in both pagination modes, retaining disabled members and always excluding deleted users, even when the status expression selects deleted.
- Audit identity contains actor, operation path, `targetType: "user"`, target ID when known, request ID, the configured trusted IP header and User-Agent. Success `details.changes` contains only changed name/email/disabled/deleted/passwordSetupRequired/roles values as `{ from, to }`. Creation adds no delivery-request extra; creation failures without an ID use `details.email`. Welcome requests record `welcomeEmailRequested: true`; reset records `passwordResetEmailRequested: true` when requested. Readers retain historical `setupEmailRequested`. Failure records have no changes. Passwords, hashes and tokens never enter these records.
- No new environment keys are required. `sendWelcomeEmail` locks and validates the target and provider inside its audited transaction, admitting pending accounts whose `lastSignInAt` is null; it issues a 72-hour link before commit. Reset issues a 24-hour link after revoking old access in the same transaction, only when email was requested. After commit, both paths build `user.welcome` or `user.password-reset` in the recipient's saved locale and await the RPC context's email sender with its request ID. The links use the validated `BETTER_AUTH_URL`, including a trailing slash; neither administrator path uses Better Auth's reset-email callback. Creation neither requires a provider nor sends email; Admin requests welcome email separately after known creation/assignment.
- A failed welcome delivery returns `EMAIL_DELIVERY_FAILED` with HTTP 502 and its failure kind, preserving the accepted-request success audit. A failed reset delivery returns `passwordResetEmail: "failed"` while the credential change and audit stay committed; accepted delivery returns `"sent"`. Reset without email omits that field. Only a sender result with `status: "failed"` is a delivery failure.

### Validation and errors

| Condition                                                                     | Required result                                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No session / pending setup / ordinary authenticated actor                     | `UNAUTHORIZED` / `PASSWORD_SETUP_REQUIRED` / `FORBIDDEN`; no business audit                                                                                                                                    |
| Invalid or extra input                                                        | `BAD_REQUEST`; no user change or business audit                                                                                                                                                                |
| Unknown target                                                                | `NOT_FOUND`; one failure audit                                                                                                                                                                                 |
| Super-admin target, or self-disable/delete/reset/revokeSessions                              | `USER_PROTECTED` (21001), HTTP 403; unchanged target and one failure audit                                                                                                                                     |
| Operation unavailable in the locked target state                              | `USER_STATE_CONFLICT` (21002), HTTP 409; unchanged target and one failure audit                                                                                                                                |
| Email held by a nondeleted account                                            | `EMAIL_TAKEN` (21003), HTTP 409; no new account and one failure audit                                                                                                                                          |
| Email held by a deleted account                                               | `EMAIL_BELONGS_TO_DELETED_USER` (21004), HTTP 409, public data exactly `{ userId }`; no new account and one failure audit                                                                                      |
| Email requested without a provider, or for a disabled reset target             | `SETUP_EMAIL_UNAVAILABLE` (21005), HTTP 409; no credential/session/token changes, one failure audit                                                                                                            |
| Welcome delivery fails after commit | `EMAIL_DELIVERY_FAILED` (11003), HTTP 502, public data `{ kind }`; the accepted request, link and success audit remain committed |
| In-flight first-password setup after disable/delete/reset revoked its session | `UNAUTHORIZED`; the administrative password and pending state survive. Lock the user row before separately reading the calling session, including when the setup request waited for the management transaction |
| Success-audit insert fails                                                    | Entire business transaction rolls back, including credentials, sessions and tokens; no email request                                                                                                           |
| Business rejection's audit insert fails                                       | Original rejection survives; one technical diagnostic for the audit failure                                                                                                                                    |
| Unexpected, internal or validation fault inside a write                       | Rollback, normal error-boundary handling and no business-failure audit                                                                                                                                         |

Accepted native-auth concurrency limit: Better Auth sign-in, password change and recovery do not share the administrative target-user row lock, so an already in-flight request can finish after access revocation or password reset. The first-password setup protection above is separate. No measured duration bounds this accepted window; future security-event auditing improves observation rather than preventing the race.

### Good, base and bad cases

- Good: create a pending account, sign in with its initial password and complete setup; reset, disable and delete each revoke its sessions and existing reset links. Enable and restore revive no old access; restore retains disabled/pending flags.
- Base: rename an account to its existing name succeeds with an empty `changes` object and one audit record. A default list excludes deleted accounts.
- Bad: two simultaneous disables of one account yield one success and one state conflict; two creates with the same email yield one account and one email conflict. Each result has its own audit outcome.

### Tests

- Preserve the independent [16-case allow-list matrix](../../packages/contracts/src/modules/user/utils/user-operations.util.test.ts), its operation order/mutable result and exact rejection definitions across all nine operations, including overlapping protection/state conditions and disabled welcome email. Retain access tables and handler/path coverage. Test all declared RPCs across rejected actors, invalid inputs and target states, including protected and unknown targets.
- Assert exact outputs and independent error code/number/status. Cover accepted name/password bounds through real login and email normalization/conflicts; the [creation schema tests](../../packages/contracts/src/modules/user/schemas/create-user.schema.test.ts) own the adjacent rejected bounds. Lists cover advanced filters, statuses, totals and page correction; the [list-query tests](../../apps/api/src/infra/list-query/list-query.base.test.ts) own literal `%`, `_`, backslash, ties and limits.
- Assert exact audit fields for every write; permission/input failures write none; own first-password setup commits with its security audit. Isolate table-wide fixtures and temporary CHECK constraints in real databases, without production test switches. Audit insertion failure restores the password, sessions and working reset links.
- Retain disable/delete/reset in-flight setup tests and the helper's observed lock wait. Check the session in a separate statement after locking: a predicate evaluated before waiting can retain an old snapshot. Same-session setup races yield one success and one `PASSWORD_SETUP_NOT_REQUIRED`.
- [Service tests](../../apps/api/src/modules/user/services/user.service.test.ts) pause the configured real hash: the backend has no transaction and another connection obtains the target lock with `FOR UPDATE NOWAIT`. Release stores a working credential and success audit. [Type tests](../../apps/api/src/modules/user/types/user-audit.types.test.ts) enforce exact fields/value types, excluding credentials and unknown changes/details keys.
- Consume welcome/reset links from the log provider, checking 72/24-hour expiry and native acceptance with a trailing-slash base URL. Cover welcome delivery success and all four failure kinds, reset with/without email and sent/failed outcomes, saved locale, request-ID correlation and committed audits/credentials after delivery failure. Unavailable email fails before mutation and leaves only a failure audit. Preserve real workerd create/list/reset/disable/enable and Node↔Worker credentials/sessions.
- Preserve packed declarations and Admin's exhaustive user/role-code bilingual mapping; test paths are listed [above](#existing-regression-sources).

### Wrong versus correct

Writing the account first and inserting its success audit afterwards can acknowledge an untraceable change. Keep both inside the wrapper's transaction:

```ts
return await runAuditedOperation(db, request, metadata, async (tx) => {
  // Lock and validate the target, then mutate using tx.
  return { result: { userId }, changes };
});
```

Send administrator welcome/password reset emails only after that promise succeeds. The transaction's rollback must precede a separate failure-audit insert, since an insert inside the failed transaction would disappear with it.

## Role and assignment contract

### 1. Scope and trigger

[Role contracts](../../packages/contracts/src/modules/role/role.contract.ts) and [router integration tests](../../apps/api/src/modules/role/role.router.test.ts) define seven operations. `role.list` requires `PERMISSION.ROLE.READ`; create/update/delete/restore/addMembers/removeMember require `AUTHORIZATION.SUPER_ADMIN`. Missing session, deleted, disabled and pending account state outrank that flag; an ordinary account with every catalog permission still cannot write roles.

### 2. Signatures

| RPC                            | Access      | Input                                          | Output                                                      |
| ------------------------------ | ----------- | ---------------------------------------------- | ----------------------------------------------------------- |
| `role.list`                    | role.read   | `roleSearchConfig.offsetInput`                 | `roleSearchConfig.offsetOutput`                             |
| `role.create`                  | super-admin | `{ key, name: { en, "zh-CN"? }, permissions }` | `{ roleId }`                                                |
| `role.update`                  | super-admin | `{ roleId, name: { en?, "zh-CN"?: string \| null }, permissions, version }`, required patch ({} allowed), no key | `{ roleId }` |
| `role.delete` / `role.restore` | super-admin | `{ roleId }`                                   | `{ roleId }`                                                |
| `role.addMembers`              | super-admin | `{ roleId, userIds }`, 1–100 distinct UUIDs    | `{ roleId }`                                                |
| `role.removeMember`            | super-admin | `{ roleId, userId }`                           | `{ roleId }`                                                |
| `user.setRoles`                | super-admin | `{ userId, roleIds, version }`, 0–100 distinct UUIDs | `{ userId }`                                          |

### 3. Request, response and persistence

- Database-generated UUIDv7 IDs, timezone-aware timestamps, named checks/FKs and composite assignment/permission primary keys are physical constraints. Keys use the 2–64 character lowercase format; names trim to 1–64. Deleted roles reserve keys and explicitly stored same-language names ignoring letter case; absent Chinese reserves nothing through fallback. The JSONB CHECK requires an object, English and valid trimmed 1–64 character strings in every entry; no stored JSON null.
- Role inputs reject duplicate/unknown permissions and a write without its module read. Read outputs filter unknown stored keys and do not revalidate obsolete dependency rules. Permission decisions and `account.me` must change on the next request with the same cookie after assignment, permission, deletion or super-admin flag changes.
- `role.list` uses `roleSearchConfig.offsetInput` and `offsetOutput`: default20/max100 size, key/name keyword search, key/creation sorting and matching ID ties. Status uses the validated field expression; default and negative-only criteria exclude deleted roles. Positive equality/membership selecting deleted expands scope before applying the entire expression. Counts and corrected pages share the same scope; cursor requests are rejected by this offset-only RPC. Keyword searches key OR any explicit translation value, excluding locale keys/serialization; escaping and aliases are preserved. Outputs contain only id/key/name/status/permissions/memberCount/createdAt/version and return the complete name map unchanged; disabled users still count as members.
- Create requires English and optional supported translations. Update applies a per-language patch: omitted keys retain, text replaces, optional null removes the key, and English cannot clear. Patches merge against the current map under the role lock; two patches based on the same version conflict ([edit versions](#edit-versions)). Equal/omitted values produce no name audit. Historical nameEn/nameZh audit JSON is unchanged.
- UUID case variants count as duplicates. Write schemas reject extra fields. No new environment key is required; database and optional email context retain their existing runtime owners.
- Every write shares its success audit transaction; business failures roll back before their failure record. Role audits use `targetType: "role"`, whitelisted key/name.en/name.zh-CN/permissions/deleted changes, and actual addedUserIds/removedUserIds. A deleted role records all removed users; restoration preserves metadata and permissions with zero members. User deletion similarly records lost role keys; disabling preserves assignments.
- `user.sendWelcomeEmail` locks before its shared target decision, preserving super-admin protection, deleted state conflict, disabled SETUP_EMAIL_UNAVAILABLE and the pending, never-signed-in rule; its API-owned provider check follows. Consume a real 72-hour log-provider link. Missing provider and unknown/protected/wrong-state targets retain their failure audits; failed delivery returns EMAIL_DELIVERY_FAILED with its kind while preserving the committed accepted-request audit.

### 4. Validation and error matrix

| Condition                                                                            | Required result                                                                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing/deleted/disabled/pending actor; ordinary actor attempting super-admin writes | Existing access-state precedence; no business audit                                                                                          |
| Invalid, duplicate or extra input; write permission missing its module read          | BAD_REQUEST with registered field/rule data; no business audit                                                                               |
| Unknown role or user                                                                 | NOT_FOUND                                                                                                                                    |
| Active key/name collision                                                            | ROLE_KEY_TAKEN (22001), or ROLE_NAME_TAKEN (22003) with `{ locale }`; HTTP 409                                                               |
| Deleted key/name reservation                                                         | ROLE_KEY_BELONGS_TO_DELETED_ROLE (22002) with `{ roleId }`, or ROLE_NAME_BELONGS_TO_DELETED_ROLE (22004) with `{ roleId, locale }`; HTTP 409 |
| Incompatible locked role state                                                       | ROLE_STATE_CONFLICT (22005), HTTP 409                                                                                                        |
| Deleted/protected member target                                                      | USER_STATE_CONFLICT / USER_PROTECTED; no membership change                                                                                   |
| Removing an eligible non-member or adding an existing member                         | Successful no-op with actual empty added/removed IDs                                                                                         |

Collision priority is key, English, then Chinese. Members must exist, be non-deleted and not super administrators.

### 5. Good, base and bad cases

- Good: assign two live roles, update their grants and observe the union on the next request with the same cookie; disabling preserves assignments.
- Base: a new role has zero members. Deleting removes assignments; restoration preserves metadata/permissions and has zero members.
- Bad: an ordinary account holding every catalog permission still cannot change roles. A competing deleted-name reservation yields the precise role/locale conflict, without a partial write.

### 6. Required tests

- Hold real database locks to test role deletion against `setRoles`/`addMembers` and user deletion against `addMembers`. Users lock before roles, and sets sort by ID in SQL. Assert no deadlock and no membership of a deleted role, including reversed input orders; a deletion that finds a member added during its lock wait answers `EDIT_CONFLICT`. Member add/remove reuses the shared `setRoles` target decision from real locked state. Preserve batch rejection order: any missing requested user first, then per-user rejection in SQL ID order (protected before deleted for that user), then role checks. Mixed missing/deleted/protected batches and reversed request order must preserve the exact error, a single empty-details failure audit and unchanged assignments.
- Exercise simultaneous creates and a held uncommitted deleted-name reservation: one winner, the precise role/locale conflict after savepoint rollback, and one audit per outcome. After an observed unique failure, move the winner before the follow-up read and retain the exact constraint-based conflict and original cause; unknown failures remain internal. Send uppercase user UUIDs and interleave role deletion between membership reading and deletion to verify that user audits contain only their actual removals. Force audit insertion failure in an isolated fixture database and prove the entire new role or membership replacement rolls back.
- Assert full Role/User maps in both modes, nested name validation issues, patch/clear/no-op behavior, a same-version conflict and sequential versions applied in lock order. Real PostgreSQL covers explicit-only uniqueness including deleted reservations/fallback homonyms, translation-value-only alias/count/page search and audit rollback. Fresh database initialization through the installed Kit command and ORM test fixture creates the canonical JSONB Role schema, validator, constraints/indexes and relationships directly; the original snapshot must agree with the current source. No legacy Role-name migration regression is required.
- Preserve shared schema/source/packed negative types, bilingual error copy, all eight User menu actions and the Role action matrix, access-path coverage and real workerd role creation/assignment and the next-request permission decision in both runtimes.

### 7. Wrong versus correct

Wrong: member add/remove takes a role lock before its user locks, reversing the shared assignment order and allowing a deletion race to deadlock.

Correct: take user locks in SQL ID order first, then the role lock. The real member-add path starts with:

```ts
await lockRoleMembers(tx, input.userIds, request.actorId);
// The role service then takes the role's FOR UPDATE lock.
```

The [membership service](../../apps/api/src/modules/role/services/role-membership.service.ts) owns the ordered user lock; the role service and setRoles path retain their distinct required lock modes.

## Operation-log query contract

### Scope and access

Apply these checks to [auditLog.list](../../packages/contracts/src/modules/audit-log/audit-log.contract.ts) and its [service](../../apps/api/src/modules/audit-log/services/audit-log-list.service.ts), the administrative operation-log procedure; account self history reuses its internal query service with fixed scope. Records stay immutable: no edit, delete, export or purge path exists, and reading writes no audit record. Access is `auditLog.read` or a super administrator; a missing session or deleted actor gets `UNAUTHORIZED`, pending setup `PASSWORD_SETUP_REQUIRED`, disabled `ACCOUNT_DISABLED` and an ungranted account `FORBIDDEN`. A reader sees every record and field, including IP, User-Agent, failure emails and permission changes. Apply the index-only `audit-log-indexes` migration before API, then Admin.

### Request and response

- Input is `auditLogSearchConfig.cursorInput`: explicit `pagination: "cursor"`, default20/max100 size, default `-occurredAt` with `occurredAt` the only sort and matching-direction ID ties. Omitted or offset pagination, page keys, malformed cursors, a non-UUID `targetId`, undeclared sorts or filter fields and REFERENCE rules with another operator or non-UUID values are `BAD_REQUEST`.
- Field expressions cover the half-open `occurredAt` range, `action` / `targetType` / `outcome` enum membership and `actorId` REFERENCE `in` / `notIn`, including grouped rules, nullable `isNull`/`isNotNull` and `notIn` including anonymous rows. Keyword matches the actor's current name or email literally and case-insensitively through the relation EXISTS.
- The optional `targetId` UUID scope, set by Users and Roles row actions, applies identically to rows and both-direction cursor existence: an anchor taken outside the scope still pages only scoped rows with exact flags.
- Output is `{ items, pagination }` with cursor metadata and exactly the `auditLogSchema` fields per item; the private cursor position stays outside items.

### Resolution and details

- Anonymous failed sign-ins return null actor ID and actor; no attempted email is stored.
- Names resolve at read time: actor name, email and deleted state come from the `actor` relation; user/role targets, `addedUserIds` / `removedUserIds` and the role keys of a user's `roles` change resolve through the user and role summary services, one batched query per kind, including soft-deleted rows marked `deleted`. A renamed actor or target shows its current name.
- `target` is null when `targetId` is null, such as a rejected creation named by `details.email` or `details.key`, or when the stored ID no longer resolves; the record still returns.
- `details.changes` passes through as a generic field → `{ from, to }` map, so historical keys such as pre-JSONB `nameEn` remain readable. Known extras keep their types, including nonnegative `revokedSessionCount` (zero retained) and nullable `affectedUserAgent`; unknown stored extras are dropped from the response and remain in storage.
- `AUDIT_ACTIONS` and `AUDIT_TARGET_TYPES` are append-only. Reads parse each stored key against them, so removing or renaming a key in place turns every page holding an older record into an internal error; a rename adds the new key and keeps the old one with its labels.

### Tests

The log table is shared, so [audit-log.router.test.ts](../../apps/api/src/modules/audit-log/audit-log.router.test.ts) creates its own actors, targets and records and asserts only those rows. It covers the five rejected actor states and both accepted actors without read audits; two rejected inputs, offset paging and a non-UUID `targetId` (the [search-config tests](../../packages/contracts/src/modules/audit-log/factories/audit-log-search.factory.test.ts) own the other schema rejections); forward/backward walks through timestamp ties; each enum filter and half-open date bounds; actor `in`, `notIn` and grouped rules within one target scope; literal `%`/`_` keywords and a renamed actor; scope with anchors outside it; current, deleted and unresolvable targets, creation failures, `setRoles` keys and member IDs; and a raw-inserted legacy record with a `nameEn` change and an unknown extra. [Worker tests](../../apps/api/src/worker.test.ts) read one target-scoped cursor page in workerd.

### Wrong versus correct

Wrong: add the `targetId` condition only to the rows query. The opposite-side existence check then sees other targets' records and reports a page that the scoped list cannot reach.

Correct: provide the module's target predicate once as the required pagination `scope(table)`, as `listAuditLogs` does. The helper supplies the complete `where` to rows and existence; both callbacks execute it without separately stacking scope.

## Email delivery log

### Scope and access

Apply these checks to the Resend webhook route in [app.ts](../../apps/api/src/app.ts), its [reader](../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.ts) and [event service](../../apps/api/src/modules/email/services/email-event.service.ts), and to [email.listMessages](../../packages/contracts/src/modules/email/email.contract.ts) with its [service](../../apps/api/src/modules/email/services/email-message-list.service.ts). Access to the list is `email.read` or a super administrator; `auditLog.read` and `user.read` do not grant it, and reading writes no audit record. Send records and events never hold a message body. Apply the `email_events` migration before the API, then Admin.

### Webhook

| Request | Required result |
| --- | --- |
| No `RESEND_WEBHOOK_SECRET`, or a provider other than Resend | 404; nothing is read |
| Missing Svix header, changed body, wrong secret or a timestamp outside the tolerance | 400 `BAD_REQUEST`; nothing stored; one `warn` log |
| Signed `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed` or `email.suppressed` | 200; one `email_events` row under the send record named by the `email_message_id` tag, else by the Resend email ID; bounce, failure and suppression reasons kept |
| The same event again (same `svix-id`) | 200; no second row |
| Signed event that matches no send record | 200; nothing stored; one `warn` log with the event type and IDs |
| Signed event of another type, or a stored type with a malformed payload | 200; nothing stored; one `warn` log with the type only, never the payload |

Events never change `email_messages.status` and are deleted with their send record.

### List

- Input is `emailMessageSearchConfig.cursorInput`: explicit `pagination: "cursor"`, default20/max100 size, `createdAt` the only sort with default `-createdAt` and matching-direction ID ties. Filters cover the half-open `createdAt` range and `status` / `templateKey` enum membership; the keyword matches the recipient address literally and case-insensitively. Offset pagination and undeclared fields are `BAD_REQUEST`.
- `status` is derived, by one SQL expression shared by the filter and each row: the type of the event with the latest `occurredAt` (ID breaks ties), not the latest to arrive; without events `submitted` for `sent`, `send-failed` for `failed`, and for `sending` either `sending` during the first minute or `unknown` after it. `sendStatus` returns the stored status unchanged.
- Each item returns exactly the `emailMessageSchema` fields: the recipient stored at send time, the user's current name and deleted state (`null` and `false` when the send had no user), the template key and content hash, and its events oldest first. Reads parse the stored template key and status against `EMAIL_TEMPLATE_KEYS` and `EMAIL_MESSAGE_STATUSES`, which are append-only.

### Tests

[resend-webhook-reader.factory.test.ts](../../apps/api/src/infra/email/factories/resend-webhook-reader.factory.test.ts) owns verification and payload mapping, signing with the Standard Webhooks scheme; [email-event.service.test.ts](../../apps/api/src/modules/email/services/email-event.service.test.ts) owns matching and deduplication; [email.table.test.ts](../../apps/api/src/infra/db/schema/email.table.test.ts) owns the constraints and the cascade. [app.test.ts](../../apps/api/src/app.test.ts) proves only the route's wiring, and [worker.test.ts](../../apps/api/src/worker.test.ts) sends one changed and one signed request to the bundle, because signature verification runs on workerd's crypto. The send table is shared, so [email.router.test.ts](../../apps/api/src/modules/email/email.router.test.ts) lists only its own recipients: access, offset paging, each no-event status, events arriving out of order, the status and template filters, the full item and cursor pages through a timestamp tie. [user-email-idempotency.router.test.ts](../../apps/api/src/modules/user/user-email-idempotency.router.test.ts) owns the replay rule.

### Wrong versus correct

Wrong: name the list's derived value `status` in the query's `extras`. It replaces the stored `status` column in each row, so `sendStatus` silently reports the derived value.

Correct: select it as `displayStatus` and project `{ status: row.displayStatus, sendStatus: row.status }`, as `listEmailMessages` does.

## List-query contract

### Scope

Apply these checks when adding a list procedure, changing its declaration or column mapping, or changing query compilation and pagination. The [API design standard](../coding-standards/api-design.md#list-queries) owns the wire policy; [contracts declarations](../../packages/contracts/AGENTS.md#list-declarations) and [API integration](../../apps/api/AGENTS.md#list-queries) own their respective boundaries.

### Signatures

`createSearchConfig(config)` derives the field metadata and operation input/output schemas, including checked per-mode schemas. `createListQuery(config, originalTable, columns)` retains that concrete type and exposes `compile(input)` plus both pagination methods; the caller selects with validated request `pagination`:

```ts
compile(input) => { where: (table) => SQL, orderBy: (table) => SQL[] }
paginateOffset(input, {
  scope: (table) => SQL | undefined,
  count: (where) => PromiseLike<number>,
  rows: ({ where, orderBy, limit, offset }) => PromiseLike<Item[]>,
})
paginateCursor(input, {
  scope: (table) => SQL | undefined,
  rows: ({ where, orderBy, limit, cursorValue }) =>
    PromiseLike<{ item: Item; cursorValue: unknown }[]>,
  exists: (where) => PromiseLike<boolean>,
})
```

The callback types live in [list-query.types.ts](../../apps/api/src/infra/list-query/types/list-query.types.ts); every `scope`, `where` and `cursorValue` is evaluated with the query's original or aliased table. Each pagination call requires an explicit module-owned scope; returning undefined means no extra restriction, while omitting the property is a type error. Pagination combines scope with the search expression before count/rows/retry/cursor-existence paths diverge; services execute the complete supplied `where`. The lower-level `compile(input)` remains search-only.

The factory's `const Fields extends SearchFields<NoInfer<Item>>` keeps item keys/output types authoritative, rejects inline/predeclared extra keys and restricts defaultSort to enabled keys. Ordinary keyword eligibility allows nullable/optional strings and string enums, while localizedText permits flat string maps with required English and no filter/sort; the API proves text/JSONB physical compatibility respectively. Enum choices/nullability derive from the item schema through supported public APIs. `FilterField` remains derived compiler metadata; `createFilterTreeSchema` validates incoming expressions.

### Request and response

Use the config's input schema before compilation and its output schema at the operation boundary. Omitted/explicit offset normalize identically; explicit cursor distinguishes the first request without anchors. Reject cross-mode positions, both anchors and unknown modes. Keyword trims input, treats blank as absent and matches configured keyword fields case-insensitively; `%`, `_` and backslash are literal. Independent keyword and one validated field expression combine with service scope. Admin ordinary/RQB source ownership remains in the Admin guide rather than separate API quick predicates.

Numeric ranges include both endpoints; API instant ranges include the start and exclude the end, retaining ISO offsets and database timestamp precision. Calendar-date overrides accept inclusive same-day ranges and reject reversed days; Admin converts their end to the next local midnight before sending an instant range. Nullable `notIn` includes NULL rows; other negative text/enum comparisons exclude them unless an explicit null rule includes them. Sorting adds `id` in the selected direction.

Offset count and row callbacks start concurrently. Only an out-of-range nonempty page triggers a second row query; zero total returns page 1 and pageCount 0. Cursor rows fetch one extra record, reverse the order when travelling backwards and check the opposite side concurrently; that check includes an existing anchor. Empty pages have null start/end cursors, while flags describe the data available on each side of the supplied position. No new environment variable is required.

### Validation and errors

At `createListQuery` creation, inspect physical keyword/filter mappings produced by `columns(originalTable)`; filter-only derived expressions declare a matching query family. Selected cursor requests additionally validate sort/id constraints before SQL, without rejecting valid offset-only mappings. These are the physical mappings accepted by the installed Drizzle version; verify its metadata when upgrading:

| Declaration                                    | Accepted column metadata                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Ordinary keyword or text filter                | `PgText`, `PgVarchar`, `PgChar`, including their text enums; no native enum or UUID column                               |
| Localized-text keyword                         | `PgJsonb`; flat string-map output with required English, value-only EXISTS/jsonb_each_text, no field filter/sort         |
| Number filter                                  | `dataType` starts with `number` or `bigint`, or equals `string numeric`                                                  |
| DATE/DATE_TIME display using timestamp filters | `PgTimestamp` or `PgTimestampString` with `withTimezone: true`; no `PgDate` querying                                     |
| Enum filter                                    | Text-family columns above, `PgEnumColumn` or `PgEnumObjectColumn`; values must be a subset of `enumValues` when declared |
| Boolean filter                                 | `dataType === "boolean"`                                                                                                 |
| Related keyword `{ related, on, column }`      | `column` passes the ordinary keyword rule; never a localized-text keyword, filter, sort or id                            |
| Reference filter                               | Physical `dataType === "string uuid"` column; no derived expression                                                      |

Timestamp cursor sorts use the same timezone-aware predicate as date filters. Supported non-null sorts retain their codecs; nullable timezone timestamps opt into { column, sortNulls: "lowest" }. Physical filters keep the column, ordering/boundaries use COALESCE and private cursor projection uses CASE for -infinity or exact UTC microseconds. Only the opted-in codec accepts that sentinel; public/filter dates stay strict. The tie-breaker is a non-null UUID.

| Condition                                                                                                    | Required result                                                                                                    |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Search field outputs Date, boolean, number, only null/undefined or a string/number union                     | Type error in both source and packed consumers, before runtime                                                     |
| Enum declaration has an empty values tuple, or `nullable: false`                                             | Type error; declarations are not untrusted request payloads                                                        |
| REFERENCE declared on a non-string field or with keyword/sort; an untyped one on a non-UUID field            | Type error; `createSearchConfig` also throws naming the field                                                      |
| Unknown filter field/operator, wrong value, extra tree key, excessive depth/rules or empty group             | BAD_REQUEST with the normalized issue path and registered validation rule                                          |
| Invalid keyword, field expression or sort; non-integer page/pageSize                                         | BAD_REQUEST; no silent result-set fallback                                                                         |
| Cursor with page, offset with anchors, or unknown mode                                                       | BAD_REQUEST before database callbacks                                                                              |
| Integer pagination outside bounds or last page                                                               | Corrected values returned in `pagination`                                                                          |
| Both after and before supplied                                                                               | BAD_REQUEST at the later supplied cursor key                                                                       |
| Malformed encoding/JSON, wrong sort, UUID or sort-value type in cursor                                       | BAD_REQUEST with INVALID_VALUE at after or before                                                                  |
| Date outside the shared supported profile                                                                    | BAD_REQUEST at the filter value/range endpoint or after/before; invalid cursor dates execute no database callbacks |
| Search/text mapped to a non-text column, or number/date/enum/boolean filter mapped to an incompatible column | Error naming the declared field at creation in either pagination mode, before database callbacks                   |
| Enum filter values outside the mapped column's `enumValues`                                                  | Error naming the declared field at creation in either pagination mode                                              |
| Date filter mapped to timestamp without timezone, or mismatched derived filter family                        | Error naming the declared field at helper creation; only supported query semantics are accepted                    |
| Nullable cursor sort without lowest-null opt-in, unsupported/timezoneless sort or invalid id mapping                                          | Selected cursor request fails before callbacks; valid offset queries remain available                              |

### Good, base and bad cases

- Good: combine a literal keyword and nested filter, then traverse timestamp duplicates in both directions at pageSize 1 with each record appearing once.
- Base: omitted options use the declared sort and page size; empty offset data returns page 1, zero total/pageCount and false flags.
- Bad: send a cursor from a different sort or a filter with an undeclared key; the operation rejects it with the appropriate public issue path. A UUID or native-enum search field may have a string output type, but its column mapping must fail at creation before PostgreSQL receives `ILIKE`.

### Tests

- For each real list procedure, retain HTTP input/authentication/permission checks and prove identical full-expression/business scope for count, rows, cursor existence and offset retries. Users covers positive/negative/grouped status predicates, deleted precedence and recovery. No shared compiler test substitutes for module authorization.
- Database-backed pagination mechanism tests provide scope only at the pagination entry; count, rows and exists execute the supplied predicate without adding it again. Cover corrected rows, both-direction external anchors, original/relational aliases and explicit undefined scope with keyword/filter conditions intact; type checks preserve required scope and concrete table/item inference.
- Cover every enabled scalar/operator combination against PostgreSQL, including NULL exclusions, literal LIKE characters, SQL-looking text, fractional numeric bounds against integer columns, ISO offset/range boundaries, empty search fields and stable sort ties. Assert the size of each table-driven case set.
- Related keyword fields match literally on core and aliased relational queries, correlating through the alias, and share one predicate across offset count, rows and cursor existence; a non-text related column fails at creation. REFERENCE filters accept only physical UUID columns, compile `in`/`notIn` against PostgreSQL and round-trip flat URL and condition-tree values in Admin. Assert the size of each mapping and operator case set.
- Check physical/derived filter mappings at creation and selected cursor compatibility before callbacks, including text/native enums, enum subsets and Date/string timestamp modes. DATE display retains timestamp queries and MONEY display retains raw numeric queries; PgDate, currency transforms and new exact-money semantics remain unsupported. Assert case-set sizes; metadata-only fixtures need no database tables.
- Assert offset output with `toStrictEqual` for normal, clamped, empty and out-of-range pages, and prove count/rows start concurrently. Assert generated cursors for long ASCII and Unicode sort values are accepted on the next request; walk forwards and backwards through duplicate values, deleted/missing anchors and both endpoints, with exact flags and no private cursor metadata in `items`.
- Include database-generated timestamps and distinct microseconds within one displayed millisecond, plus date-profile/calendar boundaries. Codec tests cover Unicode/scalars/malformed tokens/sort mismatch. Source/packed checks reject incomplete columns, incompatible modes, undeclared inline/predeclared keys and non-string keyword outputs, preserving nullable/optional/enum inference. Verify generated enum choices, DATE/MONEY family mapping, normalized issue paths and precise offset/cursor page types; failing negative assertions require source/emitted diagnosis, not casts or widened types.
- Keep [contracts schema tests](../../packages/contracts/src/common/factories/search-config.factory.test.ts), the [packed consumer](../../scripts/fixtures/package-consumer.test.ts), [database-backed list tests](../../apps/api/src/infra/list-query/list-query.base.test.ts) and [codec tests](../../apps/api/src/infra/list-query/utils/cursor-codec.util.test.ts) green. Router tests over real HTTP cover default/explicit offset plus cursor first/next/previous, filters/deleted scope and mode errors; the bundled Worker covers a filtered offset page and a forward cursor walk through NULL and microsecond ties without exposing private positions. Unused infrastructure smoke does not establish endpoint execution.

### Wrong versus correct

Encoding a timestamp position from `item.createdAt.toISOString()` loses PostgreSQL microseconds and can return the anchor again on the next page. Select the paginator's `cursorValue(table)` expression through the service query, return it as private `{ item, cursorValue }` metadata, and let the paginator encode that exact position; row display formatting remains independent.

Text enums and native enums can both report `dataType: "string enum"`, but PostgreSQL does not provide `ILIKE` for native enums. For keyword/text matching:

```ts
// Wrong: this also admits native enum columns.
const acceptsText = column.dataType === "string enum";
```

```ts
// Correct: match the physical text family, including text-backed enums.
const acceptsText = ["PgText", "PgVarchar", "PgChar"].includes(column.columnType);
```

## Account appearance contract

### 1. Scope and trigger

Account preference schemas/read/patch, canonical JSONB, complete ACK, locale interleaving and client raw/config application all follow this contract. Current implementation uses `AccountMe.preferences`; locale remains separate. No legacy flat protocol/data compatibility or backfill is required.

### 2. Signatures

`account.updatePreferences(UpdatePreferencesInput): AccountMe` returns a complete account, as do locale/profile writes. `preferencesSchema` owns completed reads and strict default-free patches use matching config paths. The editor's `preview`, `commit`, `update` and `applyThemePreset` preserve existing queued writes, ACK booleans, flush settlement and recovery.

### 3. Read and write contracts

- Paths are `themePreset`, raw `themeMode`, `tokens.colors.primary/info/success/warning/error`, `tokens.colorPolicy`, `tokens.typography.rootFontSizePx`, `tokens.radius.basePx`, `components.watermark`, `layout` and eight sparse `form` leaves. Config mode is resolved light/dark outside the generic Provider. Preset writes exactly its existing seven logical choices; reset clears Form overrides rather than saving resolved defaults.
- Canonical `preferences` JSONB is additive, NOT NULL and object-checked. Nested mode/primary retain database defaults and required valid non-null checks. Locale stays separate; old columns remain unused pending authorized cleanup. Other current leaves retain the documented single-contract-writer/default-completion exception.
- Both writes ensure and lock the actor's row, merge/delete only submitted leaves against current JSONB and return complete ACK inside one transaction. Unknown stored siblings survive; reads filter them and validate all known leaves. Form omission preserves, null deletes, false/default-equal values remain explicit. Typography root size and tab height null are saved follow/auto choices.
- Merged enabled watermark needs a real nonempty source. Invalid first writes roll back the provisional row; disjoint legal patches cannot jointly commit an invalid source. A later blank account name changes neither saved options nor locale-write availability.

### 4. Validation and error matrix

| Input/state | Result |
| --- | --- |
| Unknown/removed flat keys, empty/undefined-only group, malformed known leaf | Existing BAD_REQUEST/validation issues; no write |
| Missing authentication, pending setup, disabled/deleted account | Existing account/access precedence |
| Root size outside null/integer14–20 or radius outside integer0–24/2 | Reject without changing storage |
| Invalid layout enum/range/step, invalid personal Form width outside80–240/8 | Reject without completing patch defaults |
| Missing/JSON-null/invalid canonical SQL mode or primary | SQL CHECK failure |
| Form null, false or equal-default input | Delete only leaf, or preserve explicit saved intent |
| Merged watermark without source | Roll back, issue path components.watermark.text |

### 5. Good, base and bad cases

Good: a primary-only nested patch preserves every semantic color/policy/layout sibling. Base: a missing row reads defaults and `form: {}` without insertion. Bad: replacing the JSONB object with default-completed output, using an old flat alias, or allowing two disjoint watermark writes to leave no source.

### 6. Required tests and assertion points

- Actual oRPC/PostgreSQL: missing rows, SQL defaults/required/null validity, every current leaf domain, strict groups, account states, first-row races, independent nested colors/layout/Form changes, locale interleaving, account isolation and second-session readback.
- Preserve nested unknown physical siblings on edits and eight-leaf reset while omitting them from public reads; malformed known values remain errors. Cover Form clear/false/default-equal, source races and provisional-row rollback. Locale after a later empty real name returns complete ACK without rewriting appearance.
- Real bundled workerd retains a preference save read back by Node and cross-runtime session compatibility; source/built Node entries retain session compatibility. Packed contracts/schemas declarations and the real Admin client's inferred output remain concrete.
- Admin resolver/source/editor tests distinguish raw mode/input from derived presentation; preserve full ACK/newer preview, rejection/unconfirmed/completion recovery and retired operations. Root/local Form updates preserve native values/errors/focus/submission. Provider is source-independent, config changes save nothing, and browser cache remains allowlisted.
- Validate shared closure-free bootstrap in its actual optimized emitted form, mounted hydration's first controlled commit and representative native visual/font/portal flows. Source/VM checks do not establish native first-frame pixels or deployment behavior. Final root gate/build/Admin Wrangler dry run remain required.

### 7. Wrong versus correct

Wrong: `{ brandColor: "#108846" }` or `{ tokens: { colors: submittedOnly } }` replacing stored siblings. Correct: validate `{ tokens: { colors: { primary: "#108846" } } }` and atomically merge its leaf. `{ form: { hasColon: false, labelWidth: 112 } }` retains explicit intent; `{ form: { labelWidth: null } }` deletes only width.

## Account self-service contract

### 1. Scope and trigger

Profile/device RPCs, native password change, auth-owned last-sign-in, administrative session-only revocation and self security history. Pending-setup exceptions stay limited to me and completePasswordSetup. Native audit outcomes are specified in [Account security events](#account-security-events).

### 2. Signatures

| RPC | Access | Input | Output |
| --- | --- | --- | --- |
| account.updateProfile | Full authentication, AUTHORIZATION.NONE | Strict { name }, trimmed 1–100 | Complete account.me shape |
| account.listSessions | Full authentication, AUTHORIZATION.NONE | void | { items: { id, ipAddress, userAgent, createdAt, lastActiveAt, isCurrent }[] } |
| account.revokeSession | Full authentication, AUTHORIZATION.NONE | Strict { sessionId: UUID } | void |
| account.revokeOtherSessions | Full authentication, AUTHORIZATION.NONE | void | void |
| account.listSecurityActivity | Full authentication, AUTHORIZATION.NONE | Strict { after?: cursor } | { items: SecurityActivity[], pagination } |
| account.listPasskeys | Full authentication, AUTHORIZATION.NONE | void | { items: { id, name: string \| null, createdAt }[] }, newest first |
| account.renamePasskey | Full authentication, AUTHORIZATION.NONE | Strict { passkeyId: UUID, name }, trimmed 1–64 | { passkeyId } |
| account.removePasskey | Full authentication, AUTHORIZATION.NONE | Strict { passkeyId: UUID } | { passkeyId } |
| user.revokeSessions | Existing USER.DISABLE permission | Strict { userId: UUID } | { userId } |

### 3. Contracts

- Profile calls user-owned updateOwnUser inside the audited transaction, bypassing only the administrative target matrix. Caller is actor/target for user.update; no-op changes are empty. Complete account projection/audit failure rolls back the name write, preserving preferences/grants.
- Own mutations lock the user, recheck lifecycle, then separately read its owned current session with expiry after statement_timestamp(). Transaction-start now() can precede natural expiry during a lock wait. Single deletion excludes current UUID in SQL, including uppercase spelling.
- Device rows include only own unexpired sessions, including older than 24 hours sessions; empty IP/UA becomes null and times are ISO. Tokens/credentials are absent. Revoke-others preserves current. Revocations delete expired rows too, but audit counts include only sessions unexpired at the deletion statement; a successful count of zero remains explicit. Single revocation records the affected User-Agent separately from the initiating device.
- Administrative revocation follows active/pending ordinary-target and self/super protections, deleting sessions only with appended user.revokeSessions audit. Credentials/reset tokens/memberships/state survive.
- Passkey rows expose only id, nullable name and ISO creation time, never credential material. Rename and removal lock the caller and recheck the live session like other own writes; another account's or an unknown ID is NOT_FOUND. Rename records nothing. Removal and its user.removePasskey audit, carrying the removed `passkeyName` when it had one, commit together; a foreign or unknown ID records a NOT_FOUND failure. The three native passkey management paths return 404 like the replaced device paths.
- Five replaced native profile/session paths and normalized variants return 404. Native change-password/get-session/sign-out remain. Wrong-current INVALID_PASSWORD keeps native 400 and maps to presentation 12005; revokeOtherSessions rotates cookie/UUID and rejects old/other cookies. Preserve 3/10s rate limiting.
- lastSignInAt is an input: false nullable timezone field, ISO/null in complete account/User outputs. Successful email sign-in commits its audit and database-time stamp without changing updatedAt; rotation/setup/failure do not. Audit/stamp failure rejects sign-in and compensates the inserted session before cookie delivery. Accepted in-flight native-auth races remain.
- Additive schema then separate custom max-surviving-session backfill; no history stays null. Surviving rotations/revoked-history gaps make backfill approximate. Apply before new projections; rollback retains column/data.

### 4. Validation and error matrix

| Condition | Result |
| --- | --- |
| Own caller absent/deleted or session revoked/expired after lock | UNAUTHORIZED; no effects |
| Disabled/pending caller | ACCOUNT_DISABLED/PASSWORD_SETUP_REQUIRED |
| Extra/invalid input | BAD_REQUEST |
| Current/foreign/missing single target | NOT_FOUND; no deletion |
| Foreign/missing passkey ID | NOT_FOUND; no rename or deletion; removal records a user.removePasskey failure |
| Administrative self/super or disabled/deleted target | USER_PROTECTED or USER_STATE_CONFLICT; existing failure audit |
| Success-audit or complete profile projection failure | Transaction rollback |
| Sign-in audit/stamp failure after insert | Native 500, no new cookie; remove inserted session |

### 5. Good, base and bad cases

Base: list one current device with no token. Good: super-admin self-rename with complete preferences/self-audit, or another-device revocation preserving current. Bad: any own write waiting past natural session expiry returns UNAUTHORIZED without name/session/audit changes.

### 6. Tests required

- Real PostgreSQL: strict DTOs/access/matrix, ordinary/super rename/no-op/audit/projection rollback, old-unexpired devices, current uppercase UUID, session-only admin delete/rollback and unchanged credentials/reset links/roles. Bundled Worker: rename with its audit, device list/revocation and native rotation.
- Observe real user-lock waiting; establish initial validity and transaction start before future expiry, observe database wall-clock expiry before releasing the lock, then assert all affected own writes reject with no effects. The wait and expiry are SQL, so the Node tests own them. Backdating expiry before transaction start misses this defect.
- Check all 5 native paths across canonical/trailing/double/encoded variants and methods, unchanged records/current cookie. Password tests prove wrong-current status/code, 3/10s limit, replacement cookie/UUID, old/other rejection and fresh-password sign-in.
- Stamp tests prove unchanged updatedAt, rotation/setup/failure exclusions, fail-closed session compensation and diagnostic ownership after isolated database faults. Migration fixtures cover full chain, separate backfill, exact surviving microseconds/no-history NULL and preserved records; auth generation retains normalized field. Keep packed declarations/complete consumer fixtures precise.
- NULL cursor tests walk UUID and finite-microsecond ties in ASC/DESC, both directions, with aliases/physical range/null filters/flags/scope. Ordinary date mappings reject sentinel tokens; public rows contain no private positions.

- Own setup and revocations execute through runAuditedOperation with one transaction owner; audit insertion faults restore credentials, pending state, sessions and working reset tokens. Preserve setup/user-lock concurrency checks.
- Passkey RPCs act only on the caller's rows: list ordering and safe fields, rename/remove ownership, removal rollback with its audit, NOT_FOUND for foreign IDs and the access precedence of absent/deleted/disabled/pending actors.
- Security activity rejects foreign user IDs, page size, sort and filters; only after is accepted. Ordinary full-login actors need no management grant; pending/disabled/deleted/absent actors retain the normal precedence. Return only self-targeted allowed security actions, newest20 with exact-microsecond/UUID cursors, safe DTOs and no request ID/email/arbitrary details.

### 7. Wrong versus correct

Wrong: use transaction-start now() after a lock wait, compare UUID spellings in JavaScript, or widen public dates for a private sentinel. Correct: separate post-lock statement-time read, SQL current-UUID exclusion, mapping-specific private cursor codec.

## Account security events

Two-factor extensions preserve this recorder's boundaries. Register `admin → twoFactor → security audit`: passing the password step produces no completed sign-in record/stamp or surviving authenticated session; TOTP/email/backup verification completes exactly one sign-in. Capture the signed challenge user before native consumption; wrong sign-in codes, exhaustion and lockout record anonymous known-user failures. Unknown cookies, malformed input and pre-hook rate limiting invent no identity. Enrolment/disable rotations never stamp sign-in. Add best-effort enable/disable/regenerate and first authenticator-addition successes, plus wrong current-password failures on enable/get-URI/disable/regenerate, excluding wrong enrolment codes. Authenticator addition uses user.addAuthenticator, with pre-proof unverified-factor identity; repeated valid session proofs create no duplicate addition or sign-in stamp. Preserve fail-closed sign-in/compensation and complete-native-outcome fault tests.

Test this paragraph on real PostgreSQL/Node; the bundled Worker covers only password-confirmed TOTP and email-only enrolment and their second sign-in step. Both enrolments remain disabled until proof; email-only keeps an unverified TOTP row with ten single-use backup codes and offers only OTP. Add-authenticator preserves codes; regenerate replaces them. Repeated enable on an already-protected email-only account rejects with TOTP_ALREADY_ENABLED before any native credential/session change, leaving old backups usable and audit/stamp unchanged. Status RPC accepts void under full-authentication/NONE and returns exactly `{ twoFactorEnabled, hasAuthenticator, backupCodesRemaining }`, with no secret/URI/codes/lock fields or target selector. Public options return `canUseEmailCode` alongside password recovery. Absent/deleted/disabled/pending actors retain access precedence.

Without email there is no email capability/native delivery; production rejects log delivery. Assert stored OTP is hashed, direct OTP enable/session-send/session-verify without a row/trust-device requests fail, and a stale code cannot restore access after credential reset. Remove the provider after issuing a code: both the actual code and its stored hash must receive `OTP_NOT_CONFIGURED` in session and sign-in challenge modes, preserving the OTP row, factor flag, sessions, stamp and audit count and issuing no cookie. Better Auth's omitted `otpOptions` defaults to plain comparison; the before-hook checks the actual typed plugin's `sendOTP` capability. Cover expired enrolment/sign-in codes, expired challenges and damaged signed cookies without any completion effects. Distinguish secret rotation's unreadable encrypted factors from newly issued hashed OTP. Cover leading zeros, expiry, 3/10s native path limiting, challenge exhaustion, account lockout and single-use/racing backups. Reset clears flag/rows/sessions with `details.twoFactorCleared` in its existing transaction; audit failure restores all credential effects and historical absent details stay absent. Test User BOOLEAN filters in both pagination modes/scopes, packed inference, additive migration and normalized generated schema.

Mounted Admin/Ego checks cover password-to-challenge without navigation/cache removal, exactly one email auto-send, resend/rejection/expiry/back/backup, ACK versus refresh/uncertainty, account status/rotation cleanup and Users filter/reset text. Both languages, desktop and phone keep named fields, focus and title-row controls. Secrets stay outside persistent Query variables/results, browser storage, URLs, audits and diagnostics; development email logs are the delivery exception.

Passkeys extend the same recorder. Register `admin → twoFactor → passkey → tenon-passkey-registration → security audit`. A wrong password on the passkey confirmation endpoint records a user.addPasskey INVALID_PASSWORD failure; a saved passkey records a best-effort user.addPasskey success with its `passkeyName`. Passkey sign-in success records user.signIn with the last-sign-in stamp under the fail-closed contract above, and never requires the second factor. Capture the passkey owner from the submitted credential ID before native verification: disabled, soft-deleted (answered as PASSKEY_NOT_FOUND) and bad-signature rejections record anonymous known-user failures with that code, while an unregistered credential and an expired challenge record nothing. Rejected sign-ins still advance the signature counter, a plugin limitation. Credential reset deletes the target's passkeys and records `passkeysRemoved`, including 0.

Test passkeys with the ported software authenticator on real PostgreSQL/Node: registration without, with an expired, with another session's or with a consumed grant; the 3/10s confirmation limit; the email as WebAuthn user name; a failed verification keeping the grant and a saved passkey consuming it; invalid names and `createSession: true` rejected before the challenge or grant changes; passkey sign-in for a two-factor account creating a session without a challenge; each audited and unaudited rejection; deleted answering like unregistered; and the Worker loading `generate-authenticate-options` on Miniflare.

### 1. Scope and trigger

Native sign-in, password change and password reset remain Better Auth endpoints. The infra hook is registered last and records through a runtime-injected audit-log port. Direct schema/seed auth construction may omit the port; real HTTP initialization supplies it on Node and Worker.

### 2. Signatures

`createAuth(db, config, sendEmail, recordSecurityAudit?)` receives the infra-owned `RecordSecurityAudit = (request: SecurityAuditRequest, event: SecurityAuditEvent) => Promise<void>`. Attribution contains only normalized `requestId`, configured trusted IP and initiating User-Agent. Events are a discriminated native action/outcome plus authenticated user ID, or an ephemeral attempted email for recognized sign-in failure. The audit module implements `recordSecurityAudit(db, request, event)`; infrastructure imports no business module.

| Native endpoint | Recorded outcomes |
| --- | --- |
| `/api/auth/sign-in/email` | Complete success; known-account `INVALID_EMAIL_OR_PASSWORD` or `ACCOUNT_DISABLED` failure |
| `/api/auth/change-password` | Complete success; authenticated `INVALID_PASSWORD` failure |
| `/api/auth/reset-password` | Complete recovery or first-password setup success, chosen from request-local pre-reset state |
| `/api/auth/two-factor/enable`, `/two-factor/get-totp-uri` | Wrong current password records enableTwoFactor, or addAuthenticator for get-URI on an already-protected account; setup output is not a completed success |
| `/api/auth/two-factor/verify-totp`, `/two-factor/verify-otp`, `/two-factor/verify-backup-code` | Challenge completion/failure remains sign-in; initial session proof enables2FA; first TOTP connection on protected email-only state records addAuthenticator |
| `/api/auth/two-factor/disable`, `/two-factor/generate-backup-codes` | Complete success or wrong current password; best-effort security recording |
| `/api/auth/tenon/passkey/confirm-password` | Wrong current password records user.addPasskey INVALID_PASSWORD; an issued grant is not a completed success |
| `/api/auth/passkey/verify-registration` | Saved passkey records user.addPasskey with `passkeyName`; best-effort |
| `/api/auth/passkey/verify-authentication` | Fail-closed sign-in success with stamp; known-owner ACCOUNT_DISABLED, PASSKEY_NOT_FOUND or AUTHENTICATION_FAILED failure; unregistered credential or CHALLENGE_NOT_FOUND records nothing |

`account.listSecurityActivity({ after?: string })` requires full login with `AUTHORIZATION.NONE` and no pending-setup exception. Its server-owned target/type/action scope, newest20 exact cursor read and safe DTO are covered by [account self-service](#account-self-service-contract); management permissions grant nothing to this operation.

### 3. Contracts

- Sign-in success uses the authenticated account as actor and target, including an account pending first-password setup. Rejected sign-in records only an existing attempted account (including disabled/deleted) as target, with a null actor, INVALID_EMAIL_OR_PASSWORD or ACCOUNT_DISABLED, and empty details. Unknown email, malformed input and rate-limit429 create no record; attempted email never enters stored history.
- Known-account lookup/recording can take longer than an unknown-account attempt; this timing difference is accepted. No detached recording or extra rate-limit scheme conceals it.
- Sign-in audit insertion and last-sign-in stamp share a transaction, preserving updatedAt and earlier history. A failure returns500 without a new cookie and attempts new-session deletion. A failed deletion may leave the stored session until ordinary expiry; no repair queue exists. Its correlated diagnostic retains the driver cause rather than a SQL wrapper that binds the session token.
- Recorder diagnostics discard SQL wrappers that can contain the attempted email, retaining the actual driver cause and request/action correlation without changing the native expected rejection.
- Native password success means the complete endpoint succeeded, including token/session cleanup. Change records user.changePassword; a wrong current password records native INVALID_PASSWORD/12005. Reset uses user.completePasswordSetup when its pre-reset identity was pending, otherwise user.recoverPassword. Recorder failure preserves the acknowledged native outcome with one request-owned diagnostic.
- First-proof attribution captures request-local pre-state. Sequential repeated authenticator proofs create no duplicate event; concurrent proofs may observe the same unverified state. This follows the existing native in-flight boundary, without a new lock/idempotency layer.
- Native writes and their audits are not atomic. Intermediate faults may leave committed credentials without a completed event; they produce technical diagnostics and no fabricated security outcome. Keep response protocol, cookie rotation, rate limits and reset replay boundaries unchanged.

### 4. Validation and error matrix

| Condition | Required result |
| --- | --- |
| Unknown email, malformed sign-in or rate-limit429 | Native response; no security row |
| Known wrong-password, disabled or deleted account | Native rejection; anonymous failure row targeting that account, no attempted-email data |
| Complete sign-in audit or stamp fault | Transaction rolls back; HTTP500, no new cookie; compensate the new session |
| Compensation deletion fault | HTTP500 and no new cookie; correlated token-free fault, stored session may remain |
| Complete native password endpoint, audit insert fault | Preserve native success/cookie; diagnose missing audit |
| Native fault after credential write or during cleanup | Preserve technical error; no complete success or unchanged-credential failure row |
| HTTP initializer omits recorder | Fail visibly; never silently accept unaudited authentication |
| Active2FA user calls native enable(method: totp), including unverified email-only factor | TOTP_ALREADY_ENABLED; factor secret/backups, sessions, stamp and audits unchanged |
| First completed authenticator proof on protected email-only state | One user.addAuthenticator success, same owner actor/target, preserved backups and sign-in stamp |
| Repeated session proof, wrong enrolment code or sign-in proof | No fabricated authenticator-addition success; preserve normal native/sign-in semantics |

### 5. Good, base and bad cases

- Good: a failed known-account sign-in is anonymous; a subsequent successful sign-in records the same target with the account as actor and stamps last-sign-in in the same transaction.
- Base: password rotation creates a replacement session and one password-change event, never another sign-in event.
- Bad: reset updates a credential and later session cleanup fails. The credential may already have changed, so no complete recovery event is invented.

### 6. Tests required

- Real PostgreSQL/HTTP and bundled workerd checks cover normalized request IDs, configured trusted-IP/header and initiating User-Agent, nullable actors, safe details, runtime port wiring, known/unknown/disabled/deleted sign-ins, complete/native partial outcomes and self-service rollback/count/cursor cases. Scope historical fixtures by their action/target so new sign-in history does not alter unrelated management assertions.
- Force sign-in audit/stamp failure and compensation deletion failure independently: assert500, absence of Set-Cookie, rollback of audit/stamp, successful deletion or retained-session diagnostics as appropriate. Assert serialized diagnostics exclude the actual session token without printing it.
- Force the recorder identity lookup to fail after the native response is decided, using the isolated test database. Assert the original401 and diagnostic cause/correlation survive, while serialized logs contain no attempted value; use a boolean assertion that cannot print the value on failure.
- Inject post-credential native faults and post-success insert faults separately, checking the persisted credential, cleanup effects and event absence/presence. Preserve pending-setup reset labels, wrong-current-password12005, successful pending sign-in and exact safe DTO fields.

### 7. Wrong versus correct

Wrong: stamp or audit every session-create hook, classify password rotation as sign-in, or return a session cookie before the sign-in recorder completes. Correct: the last path-specific endpoint hook awaits the recorder; sign-in insert/stamp use one transaction and a recording fault reaches the empty500 boundary after attempted compensation. Native password auditing runs only after the full endpoint returns success and preserves that acknowledged result if recording fails.
