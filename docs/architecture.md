# Architecture

Read before adding a module or package, or a dependency between workspaces.

## Workspaces and release units

| Workspace             | Role                                                                  | Release                                                           |
| --------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `apps/admin`          | TanStack Start SPA                                                    | Separate build target; shared release policy below                |
| `apps/api`            | Hono, oRPC, Better Auth and Drizzle on Node and Cloudflare Workers    | Separate build target; shared release policy below                |
| `packages/contracts`  | oRPC contracts, Zod schemas and the permission catalog                | Private ESM/declaration build consumed by both apps               |
| `packages/exceptions` | Error registry, semantic exceptions, validation rules and public DTOs | Private ESM/declaration build consumed by contracts and both apps |

Admin and API are separate build units. Until the first production release they ship and roll back together from the same commit; afterwards they ship separately and contract changes follow the [compatibility rules](coding-standards/api-design.md#compatibility).

## Dependency direction

```text
packages/exceptions  <-  packages/contracts  <-  apps/api / apps/admin
packages/exceptions  <-------------------------  apps/api / apps/admin
```

- Admin and API never import each other; shared protocol types come from contracts and error semantics from exceptions.
- Exceptions depends only on Zod and no workspace or protocol SDK. Contracts depends on no app and on none of `drizzle-orm`, `better-auth`, `hono` or `pg`, so it stays browser-safe.
- Database and authentication code stay in API; UI stays in Admin. Extract one into `packages/*` when a second consumer appears, keeping its internal layout.
- Two layers enforce the direction: dependency declarations in each `package.json` (pnpm rejects undeclared imports) and each workspace's `no-restricted-imports` override in the root `vite.config.ts`. [Tooling](tooling.md#lint) covers changing those rules safely.

Both shared packages use runtime-neutral `vp pack` builds (tsdown) and export only `dist` entry points. Their runtime dependencies stay external, so contracts and its consumers use one exception implementation and preserve `instanceof` identity. The contracts `schemas`, `permissions` and `policies` subpaths retain runtime graphs without oRPC; the root owns oRPC metadata adaptation. Turbo builds exceptions before contracts and then the apps; [tooling](tooling.md#shared-package-builds) owns the development and verification workflow.

## Business modules

A module is a business capability: who does what to which thing. It keeps one name across contracts and API; Admin organizes code by route rather than by module ([layout](../AGENTS.md#files-and-layout)).

| Module      | Owns                                                                                                                                             | Status                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account`   | The signed-in person: profile, personal settings, first-password status, owned sessions and self security history                                                      | Contracts/API and Admin My account Profile, native password change, device management and Recent activity implemented; two-factor authentication and passkeys planned                                                    |
| `user`      | Managing accounts: list, create, rename, disable, enable, soft delete, restore, reset initial passwords, role assignment and setup-mail requests | Contracts, API and Admin list/credential/state, role-assignment, resend setup-mail and session-only sign-out actions implemented                                                                         |
| `role`      | Roles and the permissions assigned to them                                                                                                       | Contracts, API and Admin list/create/edit/delete/restore/member operations implemented                                                                                                                 |
| `audit-log` | Persisting management and security outcomes and exposing their history                                                                              | Transactional management/self-service writes, native security outcomes, the cursor-only `auditLog.list` query and the Admin operation-log page with Users/Roles row entry points implemented                                        |

- Sign-in, sign-out and password recovery belong to Better Auth, not to a module.
- Before creating a module, confirm the capability does not belong to an existing one.
- A module writes only its own tables and reaches another module's data or operations through that module's services.
- The `user` module owns writes to `users.name`, `disabledAt`, `deletedAt` and `isPasswordSetupRequired`. Account self-rename calls its locked self-write service, bypassing only the administrative target matrix, and returns the complete account projection with its `user.update` audit in one transaction. Auth infrastructure owns the physical `users`/`accounts` schema, credential creation/hashing and session helpers; `lastSignInAt` is an auth-owned email-sign-in stamp committed with its security audit. Native hooks use an infra-owned recorder port injected by each runtime entry; the audit-log module owns storage. Auth infrastructure owns ephemeral email-to-ID lookup, and attempted sign-in email is never stored. Session-only administrative revocation preserves credentials/reset links/memberships. Self-service first-password setup and profile/device orchestration remain in `account`; `user_preferences` remains account-owned.
- The role module owns every write to `roles`, `role_permissions` and `user_roles`; user operations call its membership services. User/role soft deletion clears assignments transactionally; restoration restores no memberships. Fixed user-before-role SQL lock order prevents deletion/assignment races from leaving stale grants.
- `audit-log.runAuditedOperation` owns the transaction and generic record structure; the calling module owns its typed audit payload whitelist. User services hash passwords before entering that transaction, then check business rules, lock targets and write with their success record. An authorized business rejection rolls back first, then writes a failure record; permission and input rejections never enter it. Native sign-in and wrong-current-password outcomes use the separate security recorder with the boundaries in [security-event regressions](api/regression-checks.md#account-security-events). Reading never changes records: `auditLog.list` resolves current actor, target and referenced names through user and role summary services, including soft-deleted rows, while an anonymous failed sign-in has no actor. Account self history projects the same records through a fixed target/action scope and requires only full login. The [user-management regression contract](api/regression-checks.md#user-management-and-audit-contract) owns the object rules, user audit payload and verification cases.
- Admin derives account ability in route context, checks page permission before mounting and filters navigation/actions from the same grants. Administrative hooks track sanitized result Promises in Query; credential input stays in the mounted dialog and its transport request. Successful hooks invalidate related list families before returning; a failed background read cannot reject an acknowledged write. Resumable creation retains each known acknowledgement and retries only unfinished stages. [Admin management contracts](../apps/admin/AGENTS.md#management-actions) own recovery, focus and regression obligations.
- The permission catalog aggregates module constants as `PERMISSION.USER` / `ROLE` / `AUDIT_LOG` and holds eight keys: six user-management wire keys, `role.read` and `auditLog.read`. Module-owned policies separate explicit public access, default login, the two pending-setup exceptions and business authorization. `orpc.base.ts` resolves request context and delegates pure checking to `checkAccess`; services retain object protections. Fresh requests compute ordinary accounts' live-role union, filtering retired stored keys; super administrators hold all catalog keys without a role. Only their account flag satisfies `AUTHORIZATION.SUPER_ADMIN`.
- Business roles use a UUID primary key for relationships and a separate unique, human-readable `roles.key` for business identification. Administrators supply the key at creation; it uses lowercase English letters, digits and hyphens and is immutable after saving. Localized names do not replace either identifier.

## Internationalization

- Developer-maintained system copy lives in version-controlled JSON language files and ships with the application. There is no administrator-facing editor for system copy.
- Administrator-maintained business translations live in the database and can change without an application release. Custom role names use a validated `roles.name` JSONB map with required English and optional Simplified Chinese. Read APIs return the complete map; Admin resolves it through the current router language order and English fallback. Explicit same-language names are unique ignoring letter case, including deleted rows; fallback does not reserve another language's name. A new supported language needs matched schemas/catalogs and its explicit-name expression index, without a new name column. [Localized business text](adr/0003-localized-business-text.md) owns the map, patch, search and transition contracts.
- Signed-in language preferences belong to the account and persist across device sign-ins. Guest language uses browser memory with an English default; account language takes precedence after sign-in, and browser memory retains the language after sign-out. New accounts default to English.
- Persistence uses the account-owned [user_preferences](../apps/api/src/infra/db/schema/account.table.ts) table with a unique `user_id` foreign key. It stores locale, theme mode, brand colour and sparse layout preferences; reads complete missing values with contract defaults, and the first save creates the row. Preferences add no Better Auth user fields; the separate nullable `lastSignInAt` field belongs to email-sign-in tracking.
- Admin uses i18next with react-i18next and JSON resources split by namespace, bundling only English `common` and loading each other language and namespace file on demand, with an instance per router and the [Admin language lifecycle](../apps/admin/AGENTS.md#internationalization). API and contracts currently have no translation runtime. Both system-copy catalogs must pass completeness checks, with English as the runtime fallback. Role-name requirements and fallback behavior are recorded in [Product](../PRODUCT.md#capabilities-and-constraints).
- Apply the additive preference migration before deploying matched API and Admin builds. Until the first production release, both builds use the same commit and roll back together; retain the preference table and saved data during application rollback.

## Runtime topology

- Node development uses native TypeScript; production uses `vp pack` ESM and source maps. The Cloudflare plugin builds Worker modules through `vp build`, and Wrangler deploys its generated `no_bundle` configuration. These targets have separate output directories and share business code.
- The [Node entry](../apps/api/src/node.ts) and the [Workers entry](../apps/api/src/worker.ts) serve the same [Hono app](../apps/api/src/app.ts), which mounts `/api/rpc`, `/api/auth` and `/api/health`.
- Admin calls the API same-origin under `/api`: the Vite dev server proxies it locally, and Caddy or Cloudflare routing does in deployment ([deployment guide](../deploy/README.md)).

## Error architecture

The [accepted error architecture decision](adr/0001-transport-independent-errors.md) gives Tenon a transport-independent exception family, validated public data and protocol adapters. Services throw semantic Tenon exceptions. API catch points normalize unknown failures, record internal faults once, and project `data.tenon` for oRPC or a DTO body for Hono/Worker errors. Better Auth retains its native protocol and observes failures in the owning request context. Admin normalizes both protocols into remote or communication exceptions; local callbacks and rendering failures remain local errors.

`packages/exceptions` (`@tenon/exceptions`) owns `TENON_ERRORS`, `VALIDATION_RULES`, constructors and public schemas; its only runtime dependency is Zod. Each definition supplies a stable string code, domain-based five-digit `codeNumber`, kind, fixed English message and optional public data schema. Consumers use registry definitions or `.code`, and each contract selects its allowed errors. HTTP status belongs to the API adapter, not the exception. The backend logger stays in API, its only consumer.

Public errors contain only registry identity, validated data and the request ID. Clients translate codes and constrained parameters in the current language; backend-originated content such as email still needs separate localization using `user_preferences.locale`. Administrator-maintained multilingual business data is returned unchanged.

Admin displays a copyable code number and request ID on form/page server failures. Fields own their validation feedback, including invalidation after related input changes. A successful write stays acknowledged when later navigation fails, and an unconfirmed write offers a state check instead of resubmission. Backend logs remain console JSON; no frontend logging or remote monitoring collector is installed.

Request input validation becomes BAD_REQUEST with field paths, rule codes and constrained parameters. Decode failures are handled outside procedure clients through the public handler interceptor. Internal configuration, data and output validation remain internal faults. Backend JSON logs retain original diagnostic messages and stacks with up to five distinct causes, and exclude arbitrary exception properties and request snapshots. Node and workerd use the same request ID for the response, DTO and diagnostic log.
