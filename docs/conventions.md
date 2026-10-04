# Project Conventions

How this repository applies the [coding standards](coding-standards/index.md) when writing code. Read before any code change.

## TypeScript mode

- Write erasable TypeScript only (`erasableSyntaxOnly` in `tsconfig.base.json`), because Node development runs the API's TypeScript directly through type stripping; production executes its built ESM. [TypeScript syntax](coding-standards/typescript.md#syntax) lists what that excludes.
- Shared packages export ESM JavaScript and declarations from `dist`, built with `vp pack` (tsdown). Consumers resolve the same artifacts during development and production; Turbo orders package builds before consumers. Each workspace keeps its own strict `tsc --noEmit` check, and the packed-package check validates emitted declarations without repository source. There are no TypeScript Project References.
- Define a set of literal values once. When code beside a Zod schema needs the same values, either export the schema and read them through `.options` or `z.infer`, or keep them in an `as const` tuple passed to `z.enum` and constrain any lookup table with `satisfies Record<(typeof TUPLE)[number], …>`, as in [the sign-in route](../apps/admin/src/routes/_guest/sign-in.tsx).

## Imports

- Relative imports include the `.ts` or `.tsx` extension.
- Import files in your own directory and its subdirectories relatively, such as `./schemas/account-me.schema.ts`. Reach any other file in the package through `#/`, such as `#/infra/db/db.factory.ts` or `#/lib/instances/orpc.instance.ts`; lint rejects every import that starts with `../`:
  - Every workspace declares `"#/*": "./src/*"` in the `imports` field of its own `package.json`; the API also maps `#test/*` to its `test/` fixtures. `#/` always means that package's source. `vp pack` resolves these imports inside Node and shared-package artifacts; no source alias may remain in emitted JavaScript or declarations.
  - Node, TypeScript, Vite+/Vitest and the `auth` CLI resolve it natively, and shadcn's `components.json` aliases use it. Node ignores tsconfig `paths` when it runs the API's TypeScript directly, so workspaces do not declare them.
  - Drizzle Kit's bundled esbuild rejects `#/`, so `drizzle.config.ts` and `*.table.ts` files keep relative imports. Lint still rejects `../` in them, so they import only package names and files beside or below them.
- Import another workspace only through its package name and `exports`, and declare it in your own `package.json`. Both apps declare `@tenon/contracts` and `@tenon/exceptions` as `workspace:*`; their public exports always point at built artifacts.

## Files and layout

File names, kinds, directory layout and where new code goes live in the root [AGENTS.md](../AGENTS.md#files-and-layout), which every coding agent loads at start.

## Lint facts for authors

- Prefix intentionally unused arguments, caught errors and variables with `_`; properties omitted beside an object rest are also allowed. Other unused declarations fail lint.
- Duplicate imports fail lint, but a separate `import type` beside a value import from the same module is allowed.
- No lint rule checks identifier names; review enforces [naming](coding-standards/naming.md).
