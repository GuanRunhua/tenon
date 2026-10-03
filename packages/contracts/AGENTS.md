# packages/contracts

Browser-safe oRPC contracts, Zod schemas, errors and permissions shared by API and Admin. The root [AGENTS.md](../../AGENTS.md) and its reading table apply. These rules also bind API or Admin changes that consume the public protocol without changing files in this package.

They bind the [API design standard](../../docs/coding-standards/api-design.md), including its compatibility rules.

## Public boundary

- Runtime dependencies are limited to `@orpc/contract`, `zod` and `@casl/ability`, so the package runs in the browser, on Node and on Workers. [package.json](package.json) owns the dependency and export declarations; [the workspace catalog](../../pnpm-workspace.yaml) owns shared versions.
- Consumers import only the package root or its exported subpaths: `.`, `./errors` and `./permissions`, as declared in `package.json#exports`.
- After an oRPC upgrade ([dependency policy](../../docs/tooling.md#dependencies)), update the template below to match the installed API.

## Procedures

- Every procedure starts from [base](src/errors/common-errors.base.ts), declares [access metadata](src/permissions/utils/access.util.ts) exactly once (`"public"`, `"signed-in"`, `"authenticated"` or one permission key), then `.input()` and `.output()`. A procedure without input uses an explicit `z.void()` input schema.
- `"signed-in"` admits an account pending first-password setup; `"authenticated"` and permission keys do not. Use `"signed-in"` only for what that account needs before setup, such as reading itself and completing setup.
- Common errors live on `base`; a procedure-specific error goes in that procedure's `.errors()`. Each new code also needs an HTTP status in the API ([API errors](../../apps/api/AGENTS.md#errors-and-logging)).
- Input and output schemas live in `src/modules/<module>/schemas/`; genuinely shared schemas, such as the [password schema](src/common/schemas/password.schema.ts), live in `src/common/`. [orpc.contract.ts](src/orpc.contract.ts) composes the module contracts into `orpcContract`, and [src/index.ts](src/index.ts) only re-exports.
- [account.me](src/modules/account/account.contract.ts) and its [schemas](src/modules/account/schemas/account-me.schema.ts) are the current example. For a permission-gated procedure with its own error, follow this template until a real one exists:

```ts
// src/modules/user/user.contract.ts
import { z } from "zod";

import { base } from "#/errors/common-errors.base.ts";
import { access } from "#/permissions/utils/access.util.ts";
import { disableUserInputSchema } from "./schemas/disable-user.schema.ts";

export const userContract = {
  disable: base
    .meta(access("user.disable"))
    .errors({ LAST_SUPER_ADMIN: {} })
    .input(disableUserInputSchema)
    .output(z.object({ userId: z.uuid() })),
};
```

## Permissions

- [The catalog](src/permissions/constants/permission-catalog.constants.ts) owns `<module>.<action>` permission keys as an `as const` array; `Access` stays derived from it. Split it into `constants/<module>-permissions.constants.ts` files when it grows.
- API and Admin build their CASL ability with the same pure [defineAbilityFor](src/permissions/ability.factory.ts).

## Not implemented yet

- A `./schemas` subpath export that re-exports only Zod schemas, their inferred types and constants, so forms and non-oRPC clients (for example axios against an OpenAPI handler) import them without loading `@orpc/contract`. It arrives with the Admin sign-in pages, which first need form schemas; schema files keep importing only Zod and other schema or constant files.
- The permission catalog is empty and grants nothing, so the template's `"user.disable"` does not type-check until that key is added. When adding the first key, also remove the temporary lint exception in [access.ts](src/permissions/utils/access.util.ts); unused-suppression checking flags it if left behind.

## Validation

- Preserve unit coverage for pure permission helpers, including [empty-catalog denial](src/permissions/ability.factory.test.ts). [API access coverage](../../apps/api/src/modules/orpc.router.test.ts) walks a nonempty router and validates every resolved access value; "declared exactly once" still needs review, because the test cannot prove it.
- After a contract change, check this package and both apps, including the [real Admin client's inferred output](../../apps/admin/src/lib/instances/orpc.instance.test.ts), so a consumer cannot silently degrade to `any`. Root `pnpm check` covers all three; a contracts-only test run does not.
- One file: `pnpm --filter @tenon/contracts exec vitest run <path>`.
