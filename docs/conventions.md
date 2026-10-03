# Project Conventions

How this repository applies the [coding standards](coding-standards/index.md) when writing code. Read before any code change.

## TypeScript mode

- Write erasable TypeScript only (`erasableSyntaxOnly` in `tsconfig.base.json`), because Node runs the API's TypeScript directly through type stripping. [TypeScript syntax](coding-standards/typescript.md#syntax) lists what that excludes.
- Workspaces export TypeScript source and consumers type-check it; there are no Project References or build steps between packages. Each workspace keeps its own `tsc --noEmit` check.

## Imports

- Relative imports include the `.ts` or `.tsx` extension.
- Within a directory and its subdirectories, import relatively. Across top-level `src/` directories, or from outside `src/` into it, use `#/`, such as `#/infra/db/db.factory.ts` or `#/lib/instances/orpc.instance.ts`:
  - Every workspace declares `"#/*": "./src/*"` in the `imports` field of its own `package.json`; the API also maps `#test/*` to its `test/` fixtures. `#/` always means the `src/` of the package that holds the importing file, so contracts source resolves correctly inside the API and Admin.
  - Node, TypeScript, Vite, Vitest, Wrangler's esbuild and the `auth` CLI resolve it natively, and shadcn's `components.json` aliases use it. Node ignores tsconfig `paths` when it runs TypeScript directly, and those paths would apply program-wide to contracts source, so workspaces do not declare them.
  - Drizzle Kit's bundled esbuild rejects `#/`, so `drizzle.config.ts` and `*.table.ts` files keep relative imports.
- Import another workspace only through its package name and `exports`, and declare it in your own `package.json`. Both apps declare `@tenon/contracts` as `workspace:*`.

## Files and layout

File names, kinds, directory layout and where new code goes live in the root [AGENTS.md](../AGENTS.md#files-and-layout), which every coding agent loads at start.

## Lint facts for authors

- Prefix intentionally unused arguments, caught errors and variables with `_`; properties omitted beside an object rest are also allowed. Other unused declarations fail lint.
- Duplicate imports fail lint, but a separate `import type` beside a value import from the same module is allowed.
- No lint rule checks identifier names; review enforces [naming](coding-standards/naming.md).
