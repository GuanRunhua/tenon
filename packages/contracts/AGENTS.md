# packages/contracts

Browser-safe oRPC contracts, Zod schemas, errors and permissions shared by API and Admin. The root [AGENTS.md](../../AGENTS.md) and its reading table apply. These rules also bind API or Admin changes that consume the public protocol without changing files in this package.

They bind the [API design standard](../../docs/coding-standards/api-design.md), including its compatibility rules.

## Public boundary

- Runtime dependencies are limited to `@orpc/contract`, `zod`, `@casl/ability` and `@tenon/exceptions`, so the package runs in the browser, on Node and on Workers. [package.json](package.json) owns the dependency and export declarations; [the workspace catalog](../../pnpm-workspace.yaml) owns shared versions.
- Consumers import only the package root or its exported subpaths: `.`, `./errors`, `./permissions` and `./schemas`, as declared in `package.json#exports`.
- [vite.config.ts](vite.config.ts) `pack` emits ESM and declarations for all four entries, which resolve only `dist`. Dependencies remain external, including exceptions so every consumer uses the same classes. Node types are development-only for checking this build config. Follow [shared-package builds](../../docs/tooling.md#shared-package-builds).
- [`./schemas`](src/schemas/index.ts) re-exports only Zod schemas, their inferred types and constants, so forms and non-oRPC clients import them without loading `@orpc/contract`. Schema files keep importing only Zod, browser-safe exceptions, and other schema or constant files.
- After an oRPC upgrade ([dependency policy](../../docs/tooling.md#dependencies)), update the template below to match the installed API.

## Procedures

- Every procedure starts from [base](src/errors/common-errors.base.ts), declares [access metadata](src/permissions/utils/access.util.ts) exactly once (`"public"`, `"signed-in"`, `"authenticated"` or one permission key), then `.input()` and `.output()`. A procedure without input uses an explicit `z.void()` input schema.
- `"signed-in"` admits an account pending first-password setup; `"authenticated"` and permission keys do not. Use `"signed-in"` only for what that account needs before setup, such as reading itself and completing setup.
- Error definitions live in `TENON_ERRORS` in `@tenon/exceptions`. The oRPC `base` stays here and selects common errors; each operation selects its own additions with `rpcErrorDataSchema`, which validates `data.tenon`. Each API-produced code also needs an HTTP status in the API ([API errors](../../apps/api/AGENTS.md#errors-and-logging)).
- Input and output schemas live in `src/modules/<module>/schemas/`; genuinely shared schemas, such as the [password schema](src/common/schemas/password.schema.ts), live in `src/common/`. [orpc.contract.ts](src/orpc.contract.ts) composes the module contracts into `orpcContract`, and [src/index.ts](src/index.ts) only re-exports.
- [account.me](src/modules/account/account.contract.ts) and its [schema](src/modules/account/schemas/account-me.schema.ts) demonstrate signed-in access. [userContract](src/modules/user/user.contract.ts) is the permission-gated example: `disable` and `enable` share `user.disable`, target writes declare `USER_PROTECTED` and `USER_STATE_CONFLICT`, and write responses use `{ userId }`. Creation's `EMAIL_BELONGS_TO_DELETED_USER` carries `{ userId }` through the validated public error envelope.

## List declarations

- Use [createSearchConfig](src/common/factories/search-config.factory.ts) to derive a list procedure's input/output schemas and export the module-owned config. Its item schema owns the public keys and row type; fields is a typed subset declaring valueType, keyword, search and sort once. Omitted capabilities are disabled; defaultSort belongs to an enabled sort key.
- Use VALUE_TYPES and LIST_PAGINATION from [list-query.constants.ts](src/common/constants/list-query.constants.ts). These are erasable as-const objects. Config contains no selected pagination mode: callers omit pagination for offset or send pagination: "cursor", including the first cursor request. Use the matching offsetInput/cursorInput and offsetOutput/cursorOutput schemas for checked mode-specific consumers; input/output expose the operation's union.
- Preserve item-owned key/type inference with NoInfer and reject inline and predeclared extra keys. keyword permits non-null string outputs, including nullable/optional strings and string enums; API mappings still prove SQL text compatibility. Generated date-bound keys and protocol parameters cannot collide with declared fields.
- Derive finite string-enum query choices from the item-field schema using public Zod APIs. Ordinary optional/nullable/readonly/default wrappers and synchronous refinements retain their accepted identity-preserving choices. Reject unsupported catch/value-changing/async enumeration; row defaults do not create omitted query conditions. Page-owned display maps supply labels, icons and tones, never legal-value authority.
- Keep FilterField/FilterFields as derived compiler/editor metadata, with nullable?: true and nonempty string-enum choices. [filter-tree.schema.ts](src/common/schemas/filter-tree.schema.ts) owns the strict two-level, ten-rule expression and operator/value validation. Both ordinary and RQB editors submit this Tenon-owned expression at the API boundary; ordinary URL/draft values remain independent of RQB identities.
- DATE/DATE_TIME presentation derives the existing DATE_TIME query family; MONEY presentation derives the existing NUMBER family using raw numeric values. This retains prior display/query combinations without SQL-date support, currency/unit transformations or new exact-money operators. Timestamp filters keep the [supported date profile](src/common/schemas/list-date.schema.ts): native ISO validation, years 0001–9999 and Z or offsets through ±15:59, preserving fractional precision. Calendar overrides use inclusive days/same-day bounds; converted API instant ranges are half-open with a strictly later end.
- The same procedure supports both page shapes. Reject mode-incompatible page/after/before keys, both anchors and unknown modes; preserve normalized field issue paths. Independent keyword, sort and pageSize remain separate from the one field-condition expression.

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

- [The catalog](src/permissions/constants/permission-catalog.constants.ts) owns `<module>.<action>` permission keys as an `as const` array; `Access` stays derived from it. Split it into `constants/<module>-permissions.constants.ts` files when it grows.
- API and Admin build their CASL ability with the same pure [defineAbilityFor](src/permissions/ability.factory.ts).
- The catalog contains `user.read`, `user.create`, `user.update`, `user.disable`, `user.delete` and `user.resetPassword`. `account.me.permissions` is required; the API currently grants all keys to super administrators and none to other accounts. Role-derived grants remain planned.
- [getAllowedUserOperations](src/modules/user/utils/user-operations.util.ts) is the shared object-rule function: status, super-admin target and actor identity determine available operations. It does not grant procedure permission; the API checks that separately. Preserve its complete 16-case matrix and the [user-management contract](../../docs/api/regression-checks.md#user-management-and-audit-contract).

## Validation

- Preserve unit coverage for pure permission helpers, including [empty-grant denial](src/permissions/ability.factory.test.ts). [API access coverage](../../apps/api/src/modules/orpc.router.test.ts) checks implemented module keys as well as all walked paths and access values: a contract walk alone can include unimplemented hidden contracts. "Declared exactly once" still needs review, because the test cannot prove it.
- After a contract change, check this package and both apps, including the [real Admin client's inferred output](../../apps/admin/src/lib/instances/orpc.instance.test.ts), so a consumer cannot silently degrade to `any`. Root `pnpm check` covers all workspaces; a contracts-only test run does not.
- Run `pnpm build:packages` before a direct workspace command after installation or library changes. Selected files: `pnpm --filter @tenon/contracts exec vp test run --maxWorkers=4 <path> [more-paths]`; follow [test execution](../../docs/coding-standards/testing.md#execution). `pnpm check:packages` separately validates all packed entries and declaration inference without workspace source.
