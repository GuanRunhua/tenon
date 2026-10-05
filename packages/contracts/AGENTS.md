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

- Use [defineListQuery](src/common/factories/list-query.factory.ts) to derive a list procedure's `.input(definition.input)` and `.output(definition.output)`; its access declaration still follows [Procedures](#procedures). Export the module-owned definition through the package entry when API or Admin needs its metadata.
- Use `LIST_PAGINATION` and `FILTER_FIELD_TYPES` from [list-query.constants.ts](src/common/constants/list-query.constants.ts); their union types and validation schemas derive from these objects. The factory, supporting schemas, constants and types are public at the package root.
- Keep keyword fields, quick-filter keys, advanced-filter keys and sortable keys within the item schema, which must return `id`. Quick filters cannot overlap advanced filters or replace a protocol parameter; the default sort must belong to the nonempty sort whitelist.
- Preserve `defineListQuery`'s `Search extends readonly ListSearchKey<NoInfer<Item>>[]` constraint: search keys come from string outputs of the row schema, including nullable/optional strings and string enums. ISO datetime and UUID schemas also output strings, so the API must still check whether their mapped database columns support text search.
- Keep `FilterField` as compile-time declaration metadata with `nullable?: true` and readonly nonempty enum tuples, without an unused runtime schema solely for type inference. [filter-tree.schema.ts](src/common/schemas/filter-tree.schema.ts) owns the strict two-level, ten-rule tree, operator/value validation and ISO instant bounds; its `dateValue` option accepts the Admin calendar-date schema without duplicating tree validation.
- [list-date.schema.ts](src/common/schemas/list-date.schema.ts) owns the supported date profile: native ISO validation, years 0001–9999 and `Z` or offsets through ±15:59. Default date filters and cursor values reuse `listDateTimeSchema`; calendar-date overrides retain the year check, so unsupported dates fail before querying PostgreSQL without losing valid offsets or fractional precision. Calendar-date ranges have inclusive bounds and accept the same day; instant ranges remain half-open and require a strictly later end, including sub-millisecond precision.

Example using module-owned row and status schemas:

```ts
export const userListDefinition = defineListQuery({
  item: userListItemSchema,
  pagination: LIST_PAGINATION.OFFSET,
  search: ["name", "email"],
  quickFilters: { status: userStatusSchema },
  filters: {
    name: { type: FILTER_FIELD_TYPES.TEXT },
    email: { type: FILTER_FIELD_TYPES.TEXT },
    createdAt: { type: FILTER_FIELD_TYPES.DATE },
  },
  sort: ["name", "createdAt"],
  defaultSort: "-createdAt",
  defaultPageSize: 20,
});
```

The [API design standard](../../docs/coding-standards/api-design.md#list-queries) owns the wire shape and pagination correction policy. Preserve source and packed-consumer inference for the definition, input, output and pagination mode, plus normalized validation issue paths; per-operation coverage is in [list-query regressions](../../docs/api/regression-checks.md#list-query-contract).

## Permissions

- [The catalog](src/permissions/constants/permission-catalog.constants.ts) owns `<module>.<action>` permission keys as an `as const` array; `Access` stays derived from it. Split it into `constants/<module>-permissions.constants.ts` files when it grows.
- API and Admin build their CASL ability with the same pure [defineAbilityFor](src/permissions/ability.factory.ts).
- The catalog contains `user.read`, `user.create`, `user.update`, `user.disable`, `user.delete` and `user.resetPassword`. `account.me.permissions` is required; the API currently grants all keys to super administrators and none to other accounts. Role-derived grants remain planned.
- [getAllowedUserOperations](src/modules/user/utils/user-operations.util.ts) is the shared object-rule function: status, super-admin target and actor identity determine available operations. It does not grant procedure permission; the API checks that separately. Preserve its complete 16-case matrix and the [user-management contract](../../docs/api/regression-checks.md#user-management-and-audit-contract).

## Validation

- Preserve unit coverage for pure permission helpers, including [empty-grant denial](src/permissions/ability.factory.test.ts). [API access coverage](../../apps/api/src/modules/orpc.router.test.ts) checks implemented module keys as well as all walked paths and access values: a contract walk alone can include unimplemented hidden contracts. "Declared exactly once" still needs review, because the test cannot prove it.
- After a contract change, check this package and both apps, including the [real Admin client's inferred output](../../apps/admin/src/lib/instances/orpc.instance.test.ts), so a consumer cannot silently degrade to `any`. Root `pnpm check` covers all workspaces; a contracts-only test run does not.
- Run `pnpm build:packages` before a direct workspace command after installation or library changes. One file: `pnpm --filter @tenon/contracts exec vp test run <path>`. `pnpm check:packages` separately validates all packed entries and declaration inference without workspace source.
