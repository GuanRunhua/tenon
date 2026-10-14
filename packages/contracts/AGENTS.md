# packages/contracts

Browser-safe oRPC contracts, Zod schemas, errors and permissions shared by API and Admin. The root [AGENTS.md](../../AGENTS.md) and its reading table apply. These rules also bind API or Admin changes that consume the public protocol without changing files in this package.

They bind the [API design standard](../../docs/coding-standards/api-design.md), including its compatibility rules.

## Public boundary

- Runtime dependencies are limited to `@orpc/contract`, `zod`, `@casl/ability` and `@tenon/exceptions`, so the package runs in the browser, on Node and on Workers. [package.json](package.json) owns the dependency and export declarations; [the workspace catalog](../../pnpm-workspace.yaml) owns shared versions.
- Consumers import only the package root or its exported subpaths: `.`, `./errors`, `./permissions`, `./policies` and `./schemas`, as declared in `package.json#exports`.
- [vite.config.ts](vite.config.ts) `pack` emits ESM and declarations for all five entries, which resolve only `dist`. Dependencies remain external, including exceptions so every consumer uses the same classes. Node types are development-only for checking this build config. Follow [shared-package builds](../../docs/tooling.md#shared-package-builds).
- [`./schemas`](src/schemas/index.ts) re-exports only Zod schemas, their inferred types and constants, so forms and non-oRPC clients import them without loading `@orpc/contract`. Schema files keep importing only Zod, browser-safe exceptions, and other schema or constant files.
- After an oRPC upgrade ([dependency policy](../../docs/tooling.md#dependencies)), update the template below to match the installed API.

## Procedures

- Every procedure starts from [base](src/errors/common-errors.base.ts), references a module-owned policy through [access metadata](src/common/utils/access.util.ts) exactly once, then `.input()` and `.output()`. A procedure without input uses an explicit `z.void()` input schema. The root exports `access` / `getAccess`; pure permission/policy entries do not import oRPC.
- [AccessPolicy](src/policies/types/access-policy.types.ts) and its [strict schema](src/policies/schemas/access-policy.schema.ts) separate explicit `public: true` from protected policies. Protected policies default to login and require `authorization`: one `PERMISSION` key, `AUTHORIZATION.NONE`, or `AUTHORIZATION.SUPER_ADMIN`. Public policies cannot include protected options. Only `account.me` and `account.completePasswordSetup` set `allowPendingPasswordSetup: true`; it skips pending setup only, not authentication, disabled/deleted state or authorization.
- Error definitions live in `TENON_ERRORS` in `@tenon/exceptions`. The oRPC `base` stays here and selects common errors; each operation selects its own additions with `rpcErrorDataSchema`, which validates `data.tenon`. Each API-produced code also needs an HTTP status in the API ([API errors](../../apps/api/AGENTS.md#errors-and-logging)).
- Input and output schemas live in `src/modules/<module>/schemas/`; genuinely shared schemas, such as the [password schema](src/common/schemas/password.schema.ts), live in `src/common/`. [orpc.contract.ts](src/orpc.contract.ts) composes the module contracts into `orpcContract`, and [src/index.ts](src/index.ts) only re-exports.
- [account.me](src/modules/account/account.contract.ts) and its [schema](src/modules/account/schemas/account-me.schema.ts) demonstrate protected access without business privileges and with the setup exception. [userContract](src/modules/user/user.contract.ts) is the permission-gated example: `disable` and `enable` share `PERMISSION.USER.DISABLE`, target writes declare `USER_PROTECTED` and `USER_STATE_CONFLICT`, and write responses use `{ userId }`. Creation's `EMAIL_BELONGS_TO_DELETED_USER` carries `{ userId }` through the validated public error envelope.
- `account.updateProfile`, `listSessions`, `revokeSession` and `revokeOtherSessions` require full authentication with `AUTHORIZATION.NONE`; they grant no pending-setup exception. Profile returns the complete account ACK, including required nullable ISO `lastSignInAt`, also present in User rows. Session rows expose IDs/IP/UA/times/current marker, never tokens; the [account self-service contract](../../docs/api/regression-checks.md#account-self-service-contract) owns payload and rejection details.

## List declarations

- Use [createSearchConfig](src/common/factories/search-config.factory.ts) to derive a list procedure's input/output schemas and export the module-owned config. Its item schema owns the public keys and row type; fields is a typed subset declaring valueType, keyword, search and sort once. Omitted capabilities are disabled; defaultSort belongs to an enabled sort key.
- Use VALUE_TYPES and LIST_PAGINATION from [list-query.constants.ts](src/common/constants/list-query.constants.ts). These are erasable as-const objects. Config contains no selected pagination mode: callers omit pagination for offset or send pagination: "cursor", including the first cursor request. Use the matching offsetInput/cursorInput and offsetOutput/cursorOutput schemas for checked mode-specific consumers; input/output expose the operation's union.
- Preserve item-owned key/type inference with NoInfer and reject inline and predeclared extra keys. Ordinary keyword:true permits string outputs, including nullable/optional strings and string enums; API mappings prove SQL text compatibility. `keyword: "localizedText"` permits flat string maps with required English, uses TEXT presentation metadata and physical JSONB, and enables no field filter or sort. Generated date-bound keys and protocol parameters cannot collide with declared fields.
- `VALUE_TYPES.REFERENCE` declares a UUID item field (`z.uuid()`, optionally nullable) that names a related row, such as `auditLog.actorId`. It enables only `in` / `notIn` over 1–100 distinct UUIDs, compared regardless of letter case, and never keyword or sort; `createSearchConfig` rejects any other REFERENCE declaration. The API maps it to a physical foreign key; the Admin page supplies its options.
- Derive finite string-enum query choices from the item-field schema using public Zod APIs. Ordinary optional/nullable/readonly/default wrappers and synchronous refinements retain their accepted identity-preserving choices. Reject unsupported catch/value-changing/async enumeration; row defaults do not create omitted query conditions. Page-owned display maps supply labels, icons and tones, never legal-value authority.
- Keep FilterField/FilterFields as derived compiler/editor metadata, with nullable?: true and nonempty string-enum choices. [filter-tree.schema.ts](src/common/schemas/filter-tree.schema.ts) owns the strict two-level, ten-rule expression and operator/value validation. Both ordinary and RQB editors submit this Tenon-owned expression at the API boundary; ordinary URL/draft values remain independent of RQB identities.
- DATE/DATE_TIME presentation derives the existing DATE_TIME query family; MONEY presentation derives the existing NUMBER family using raw numeric values. This retains prior display/query combinations without SQL-date support, currency/unit transformations or new exact-money operators. Timestamp filters keep the [supported date profile](src/common/schemas/list-date.schema.ts): native ISO validation, years 0001–9999 and Z or offsets through ±15:59, preserving fractional precision. Calendar overrides use inclusive days/same-day bounds; converted API instant ranges are half-open with a strictly later end.
- A procedure may expose both page shapes through input/output, or intentionally select the checked per-mode pair, as `role.list` does for offset and `auditLog.list` does for cursor, because the log grows without bound; the unselected mode fails input validation. Module-specific scalar scopes compose with each accepted input schema before callers normalize keys or requests; keep scopes separate from searchable row fields. The Users `roles` UUID scope does not make the row-summary array searchable; the operation log's optional `targetId` UUID scope composes the same way.
- For procedures supporting both page shapes, reject mode-incompatible page/after/before keys, both anchors and unknown modes; preserve normalized field issue paths. Independent keyword, sort and pageSize remain separate from the one field-condition expression.

Example using the existing row schema, which already owns status choices:

```ts
export const userSearchConfig = createSearchConfig({
  item: userSchema,
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    email: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    createdAt: { valueType: VALUE_TYPES.DATE_TIME, search: true, sort: true },
  },
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});
```

The [API design standard](../../docs/coding-standards/api-design.md#list-queries) owns wire policy. Preserve actual source and packed-consumer config/request/response inference, including default/explicit-offset equivalence and checked cursor results; [list-query regressions](../../docs/api/regression-checks.md#list-query-contract) own SQL/runtime obligations.

## Permissions

- [The catalog](src/permissions/constants/permission-catalog.constants.ts) aggregates module-owned `as const` objects as `PERMISSION.USER` / `ROLE` / `AUDIT_LOG`, deriving `PERMISSIONS` and `Permission`. Each key has short English JSDoc in its module definition. Preserve stored/wire strings. [AUTHORIZATION](src/permissions/constants/authorization.constants.ts) is separate from grantable keys.
- API and Admin build their CASL ability with the same pure [defineAbilityFor](src/permissions/ability.factory.ts). [hasPermission / isAuthorized](src/permissions/utils/authorization.util.ts) check catalog keys and authorization sentinels; NONE concerns business privileges only and SUPER_ADMIN checks the actor flag.
- [The policies entry](src/policies/index.ts) exports module policies, their type and strict schema without oRPC/Hono. Module policy constants live in each module's `constants/` directory. Shared definitions contain no secrets.
- [USER_STATUS](src/modules/user/constants/user-status.constants.ts) owns user/account lifecycle values and derives the existing schema/status array. Account state reuses UserStatus; independent role lifecycle values are not account states.
- The catalog contains eight keys: `user.read`, `user.create`, `user.update`, `user.disable`, `user.delete`, `user.resetPassword`, `role.read` and `auditLog.read`. `account.me.permissions` and `isSuperAdmin` are required. The API reads ordinary accounts' union of live-role permissions on every request and ignores retired stored keys; super administrators receive every catalog key without roles.
- [getAllowedUserOperations](src/modules/user/utils/user-operations.util.ts) is the shared object-rule function: status, super-admin target and actor identity determine available operations. It does not grant procedure permission; the API checks that separately. `setRoles` admits active, pending and disabled targets; `sendSetupEmail` admits pending targets only. `revokeSessions` admits active/pending ordinary targets other than the actor, under the existing disable permission. Preserve its complete 16-case matrix and the [user-management contract](../../docs/api/regression-checks.md#user-management-and-audit-contract).

## Role contracts

- [roleContract](src/modules/role/role.contract.ts) grants list access with `PERMISSION.ROLE.READ`; creation, editing, soft deletion, restoration and membership changes require `AUTHORIZATION.SUPER_ADMIN`. The flag remains an account attribute, never a role or grantable write permission.
- [role schemas](src/modules/role/schemas/role.schema.ts) own the immutable 2–64 character lowercase key, trimmed 1–64 character names and distinct catalog permissions. An inline Zod refinement requires each module's read permission alongside its writes; empty and read-only sets pass. Output schemas do not revalidate obsolete stored dependencies.
- [roleSearchConfig](src/modules/role/factories/role-search.factory.ts) declares key/name keyword search, key/creation sorting and status expressions. The RPC selects its offset schemas; positive deleted status criteria opt into deleted scope before evaluating the full expression. User rows include live role summaries, ordered by key; [userSearchConfig](src/modules/user/factories/user-search.factory.ts) retains the scalar UUID `roles` member scope in union, offset and cursor inputs.
- Role and User role summaries return `{ id, key, name }`, with complete `{ en, "zh-CN"? }` maps. Creates require English; updates require a name patch, with omitted keys retained, optional null deleted and {} for permission-only saves. Role schemas extend the shared canonical schemas with trim/1–64 constraints; read schemas perform no normalization or fallback. [Localized business text](../../docs/adr/0003-localized-business-text.md) owns these boundaries and explicit-name uniqueness.
- `user.setRoles` replaces a distinct set of up to 100 UUIDs; `role.addMembers` accepts 1–100 distinct UUIDs. Distinctness compares UUID values regardless of letter case. `user.create` accepts exactly name/email/password; setup-mail choice and role IDs are local Admin draft fields. `user.sendSetupEmail` is a separate acknowledged operation after creation/assignment. Only reset retains its optional sendSetupEmail flag.

## Audit-log contracts

- [auditLogContract](src/modules/audit-log/audit-log.contract.ts) exposes only `list`, gated by `AUDIT_LOG_POLICIES.list` (`PERMISSION.AUDIT_LOG.READ`), with `auditLogSearchConfig.cursorInput` / `cursorOutput`. Records are immutable: no write, export or purge procedure exists.
- [audit-actions.constants.ts](src/modules/audit-log/constants/audit-actions.constants.ts) owns append-only `AUDIT_ACTIONS`, including `user.revokeSessions`, and `AUDIT_TARGET_TYPES` / `AUDIT_OUTCOMES`. API write metadata is typed by them, so a new audited action or target type starts here; Admin labels each value.
- [auditLogSchema](src/modules/audit-log/schemas/audit-log.schema.ts) returns the stored record plus read-time names: actor name/email/deleted, a `target` union that is null when no target exists or it no longer resolves, and `references` for users and roles named in details, deleted rows included. Role names use the read schema without normalization.
- `auditDetailsSchema` keeps `changes` a generic field → `{ from, to }` JSON map, so historical keys such as pre-JSONB `nameEn` stay readable, and types only the known extras `addedUserIds`, `removedUserIds`, `setupEmailRequested`, `email` and `key`. Readers drop unknown stored extras.
- [auditLogSearchConfig](src/modules/audit-log/factories/audit-log-search.factory.ts) declares `occurredAt` as the date filter and only sort (default `-occurredAt`), enum filters for action, target type and outcome, the `actorId` REFERENCE filter and keyword over `actorName` / `actorEmail`.

## Validation

- Preserve unit coverage for pure permission helpers, including [empty-grant denial](src/permissions/ability.factory.test.ts). [API access coverage](../../apps/api/src/modules/orpc.router.test.ts) checks implemented module keys as well as all walked paths and access values: a contract walk alone can include unimplemented hidden contracts. "Declared exactly once" still needs review, because the test cannot prove it.
- After a contract change, check this package and both apps, including the [real Admin client's inferred output](../../apps/admin/src/lib/instances/orpc.instance.test.ts), so a consumer cannot silently degrade to `any`. Root `pnpm check` covers all workspaces; a contracts-only test run does not.
- Run `pnpm build:packages` before a direct workspace command after installation or library changes. Selected files: `pnpm --filter @tenon/contracts exec vp test run --maxWorkers=4 <path> [more-paths]`; follow [test execution](../../docs/coding-standards/testing.md#execution). `pnpm check:packages` separately validates all packed entries and declaration inference without workspace source.
