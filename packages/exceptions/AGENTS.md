# packages/exceptions

Browser-safe error semantics shared by contracts, API and Admin. The root [AGENTS.md](../../AGENTS.md) and [error architecture](../../docs/adr/0001-transport-independent-errors.md) apply.

## Boundary

- The only runtime dependency is Zod. Keep protocol SDKs, Node built-ins, logging, request context and other workspaces outside this package; consumers import its package root.
- [TENON_ERRORS](src/constants/tenon-errors.constants.ts) owns each string code, stable five-digit codeNumber, semantic kind, fixed English message and optional public data schema. Derive types from it; consumers reference definitions or `.code`.
- Number domains are 10xxx common, 11xxx application, 12xxx Better Auth presentation and 20xxx account. Assigned numbers stay unique and are never reused. Future modules reserve 21xxx user, 22xxx role and 23xxx audit-log.
- [VALIDATION_RULES](src/constants/validation-rules.constants.ts) owns rule codes and their parameter schemas. A custom Zod refinement declares `params: { rule: VALIDATION_RULES.PASSWORD_MISMATCH.code }`; normalization reads structured constraints, never message text. `INVALID_FORMAT` carries only the format name (`params.format`, such as `email`), never the value.

## Public projection

- Semantic constructors accept only definitions of their kind, plus optional cause and public data. Public data is typed per kind, so a constructor rejects data its kind never declares; definitions of one kind share one shape, because constructors cannot take their own type parameters. Only TenonInternalException accepts an internal message.
- Normalize unknown throws at the owning server boundary. Public projection reads registry text and validated data; invalid data becomes an internal fault whose cause is the rejected exception, keeping its code, throw site and cause chain for the log. Client remote and communication exceptions are not trusted server failures.
- [publicErrorSchema](src/schemas/public-error.schema.ts) validates code, number, kind, message and rule-specific data together. API DTOs always supply the normalized request ID; the schema permits its absence for native auth responses without that header.
- Keep the shared root entry a re-export file. Source names and kind directories follow the root layout table.

## Build boundary

- [vite.config.ts](vite.config.ts) `pack` emits neutral-platform ESM and declarations; the public root resolves only `dist`, and Zod stays external. The Node types used to check this build config are development-only.
- Follow [shared-package builds](../../docs/tooling.md#shared-package-builds). `pnpm check:packages` verifies the packed public API without this source directory; retain constructor constraints and one exception implementation across consumers.

## Validation

Run `pnpm build:packages` before direct package tests or typecheck, then the root quality gate. Constructor type checks, packed declarations, registry uniqueness, public projection and real Node/workerd consumers establish different parts of the contract; retain them together.
