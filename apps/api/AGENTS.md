# apps/api

Hono/oRPC API on Node and Cloudflare Workers: authentication, authorization and persistence. The root [AGENTS.md](../../AGENTS.md) and its reading table apply.

## Modules and layers

- Each business module has one `src/modules/<module>/<module>.router.ts`; other files follow the [module layout](../../AGENTS.md#files-and-layout). The [account router](src/modules/account/account.router.ts) and [service](src/modules/account/services/account.service.ts) are the current examples.
- Only services query the database; routers take dependencies from context and call services. Services also hold business rules, transactions and object-level authorization.
- A service is a plain exported function whose first argument is a [DbExecutor](src/infra/db/db.factory.ts): the database or a transaction. Keep this function-based design, without service classes, DI containers or repository layers.
- A module writes only its own tables and uses another module's services for that module's operations. The `user` module owns administrative `users` fields as defined in [architecture](../../docs/architecture.md#business-modules); credential and access helpers in auth infrastructure receive the same transaction.
- `src/infra/` owns configuration, auth, email and database infrastructure, oRPC plumbing and technical logging, and never imports business modules. Auth adapters, connection setup, migration tooling and test fixtures are infrastructure, not domain services. Its areas follow the [infrastructure layout](../../AGENTS.md#files-and-layout).

## Runtime

Entries, configuration, connections, email delivery or the delivery log status: read [API runtime](../../docs/api/runtime.md#runtime).

## RPC and authorization

Procedure builders, HTTP boundaries, Better Auth options, account state, permissions or user operation guards: read [RPC and authorization](../../docs/api/authorization.md).

## Request idempotency

Write keys, acknowledgements or replay: read [request idempotency](../../docs/api/writes.md#request-idempotency).

## Edit versions

Record versions or edit conflicts: read [edit versions](../../docs/api/writes.md#edit-versions).

## Business audit writes

Audited writes, audit payloads or native security events: read [business audit writes](../../docs/api/writes.md#business-audit-writes).

## Role ownership and locking

Role tables, memberships, assignment locks or role audits: read [role ownership and locking](../../docs/api/writes.md#role-ownership-and-locking).

## Operation-log reads

Operation-log listing or stored details: read [operation-log reads](../../docs/api/reads.md#operation-log-reads).

## Database

Tables, relations, defaults, indexes or migrations: read [database](../../docs/api/database-workflow.md#database).

## List queries

List helpers, keyword and filter compilation or pagination: read [list queries](../../docs/api/reads.md#list-queries).

## Errors and logging

Exceptions, status mapping, logging or Better Auth errors: read [errors and logging](../../docs/api/runtime.md#errors-and-logging).

## Type checking

- [tsconfig.json](tsconfig.json) sets `skipLibCheck` because the locked Better Auth and Drizzle declarations reference optional runtimes and fail under the locked TypeScript version. Application source stays strict. The shared packages check their source and emitted declarations separately in the root gate, with no suppressions or casts to bypass errors.

## Validation

- Every new or changed procedure gets oRPC integration tests against real PostgreSQL that cover the [API regression checks](../../docs/api/regression-checks.md). Complex service rules may also get direct service tests against the real database.
- A module change also covers its module's checks: [account](../../docs/api/modules/account.md), [user](../../docs/api/modules/user.md), [role](../../docs/api/modules/role.md), [audit-log](../../docs/api/modules/audit-log.md) or [email](../../docs/api/modules/email.md); a list procedure the [list-query checks](../../docs/api/list-query.md); native sign-in, password, two-factor or passkey auditing the [security-event checks](../../docs/api/security-events.md).
- Keep the source and built Node entry tests, the Node integration tests and the Miniflare smoke test of the real Vite+ Worker bundle green, including authentication, session and password-hash interoperability. Before deployment, measure Better Auth password-hashing CPU cost in a real Cloudflare test environment; local success does not establish production CPU limits ([deployment guide](../../deploy/README.md)).
- A native Better Auth baseline built without `onAPIError` (to compare responses) also sets `logger: { disabled: true }`; otherwise its fallback log line, which production never reaches, changes output counts.
- Before direct workspace commands, run `pnpm build:packages` after installation or library changes. Changed tests: `pnpm --filter api exec vp test run --maxWorkers=4 --changed`; selected files: `pnpm --filter api exec vp test run --maxWorkers=4 <path> [more-paths]`, with the test database prerequisite from the root [commands](../../AGENTS.md#commands); follow [test execution](../../docs/coding-standards/testing.md#execution).
