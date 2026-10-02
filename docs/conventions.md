# Project Conventions

How this repository applies the [coding standards](coding-standards/index.md) when writing code. Read before any code change.

## TypeScript mode

- Write erasable TypeScript only (`erasableSyntaxOnly` in `tsconfig.base.json`), because Node runs the API's TypeScript directly through type stripping. [TypeScript syntax](coding-standards/typescript.md#syntax) lists what that excludes.
- Workspaces export TypeScript source and consumers type-check it; there are no Project References or build steps between packages. Each workspace keeps its own `tsc --noEmit` check.

## Imports

- Relative imports include the `.ts` or `.tsx` extension.
- Within a directory and its subdirectories, import relatively. Across top-level `src/` directories, use the workspace alias:
  - API: `#infra/*`, `#modules/*` and `#test/*`, declared in the `imports` field of `apps/api/package.json`. Node ignores tsconfig `paths` when it runs TypeScript directly, so the API cannot use them.
  - Admin: `@/`, resolved by Vite and expected by shadcn.
- Import another workspace only through its package name and `exports`, and declare it in your own `package.json`. Both apps declare `@tenon/contracts` as `workspace:*`.
- `index.ts` exists only at a package root, in a directory exported as a subpath, and at `apps/api/src/modules/index.ts` (router composition). Imports inside a module point at the concrete file.

## Files

- Source files and directories use kebab-case; `unicorn/filename-case` enforces it for file names. TanStack route files under `apps/admin/src/routes/` follow TanStack's conventions instead.
- Files inside a module are named `<name>.<kind>.ts`, such as `user.router.ts` or `disable-user.schema.ts`:

| Kind | Holds |
| --- | --- |
| `contract` | A module's oRPC contract |
| `schema` | Zod schemas |
| `router` | A module's oRPC router |
| `service` | Business rules and queries |
| `table` | Drizzle table definitions |
| `queries` | Shared TanStack Query compositions |
| `types`, `constants` | Types and constants |
| `test` | Tests, beside the file they test |

## Module layout

- A business module has the same singular kebab-case name in `packages/contracts/src/modules/`, `apps/api/src/modules/` and `apps/admin/src/features/`. [Architecture](architecture.md#business-modules) records which modules own what.
- The module root holds only its main file: `<module>.contract.ts` in contracts, `<module>.router.ts` in API, the page component in Admin.
- Every other file goes in a plural directory named for its kind (`services/`, `schemas/`, `types/`, `constants/`, `components/`, `hooks/`, `queries/`), created when its first file arrives.
- Each API module has exactly one router file; a router large enough to split means the module should be split.

## Where new code goes

| Code | Location |
| --- | --- |
| Procedure contract and its schemas | `packages/contracts/src/modules/<module>/` |
| Schemas shared across modules | `packages/contracts/src/common/` |
| Permission keys | `packages/contracts/src/permissions/catalog.ts` |
| Router and services | `apps/api/src/modules/<module>/` |
| Tables | `apps/api/src/infra/db/schema/<group>.table.ts`, with relations in `apps/api/src/infra/db/relations.ts` |
| Configuration, auth, database, oRPC and logging infrastructure | `apps/api/src/infra/` |
| File route | `apps/admin/src/routes/` |
| Page, with its components, hooks and queries | `apps/admin/src/features/<module>/` |
| shadcn-generated components | `apps/admin/src/components/ui/` |
| Admin-wide layout and navigation | `apps/admin/src/components/` |
| Hooks used by two or more modules | `apps/admin/src/hooks/` |

## Lint facts for authors

- Prefix intentionally unused arguments, caught errors and variables with `_`; properties omitted beside an object rest are also allowed. Other unused declarations fail lint.
- Duplicate imports fail lint, but a separate `import type` beside a value import from the same module is allowed.
- No lint rule checks identifier names; review enforces [naming](coding-standards/naming.md).
