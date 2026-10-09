# Tenon

A single-tenant admin foundation with a TanStack Start SPA, a Hono API on Node and Cloudflare Workers, and shared oRPC contracts.

## Local development

Use the Node version in `.node-version`, the pnpm version in `package.json`, and PostgreSQL 18. Create a dedicated application database, then:

```sh
pnpm install
cp apps/api/.env.example apps/api/.env.local
```

Set the database URL and a random authentication secret in `apps/api/.env.local`. The default public origin is `http://localhost:16000`. Then:

```sh
pnpm build:packages
pnpm --filter api db:migrate
pnpm --filter api db:seed
pnpm dev
```

The seed creates the first super administrator from the `SUPER_ADMIN_*` values in `apps/api/.env.local`. Set an initial `SUPER_ADMIN_PASSWORD` of 8 to 128 characters first; the account replaces it at its first sign-in.

Admin listens on port 16000 and proxies `/api` to the API on port 16500. `/api/health` returns the configured version and commit. The initial application shell loads the current session; account screens belong to subsequent requirements.

Both shared packages export built ESM and declarations from `dist`. `pnpm dev` uses Turbo watch to build them before either app starts and rebuild them in dependency order after changes. It restarts affected app servers after their dependencies finish. Changes to an app's own source use Vite HMR or Node's existing watcher without a second Turbo restart.

## Checks and builds

Export `DATABASE_URL` in the shell before running checks. Its PostgreSQL role must be able to create and drop databases: each test run creates, migrates and removes a separate temporary database. The database named by that URL is not migrated by tests.

```sh
pnpm check
pnpm build
```

Checks first build the shared packages and run `pnpm check:packages`, which consumes their packed artifacts outside the workspace. They also cover formatting, lint, all workspace types, real PostgreSQL integration, and the Vite+ Worker modules in Miniflare. Admin builds to `apps/admin/dist/client/index.html`; API builds Node ESM to `apps/api/dist/node/node.mjs` and Worker modules plus a Wrangler output config to `apps/api/dist/worker/`, then dry-runs that output config. Node development continues to execute TypeScript directly, while production runs the built ESM with source maps. Tests and builds require no deployed Cloudflare environment.

Before running a direct workspace command such as `pnpm --filter api db:seed`, `pnpm --filter admin typecheck` or a single Vitest file, run `pnpm build:packages` after installing or changing a shared package. Root `check`, `test`, `build` and `dev` arrange the required package builds automatically.

Vite+ is project-local; no global CLI is required. `pnpm exec vp check` runs formatting and type-aware lint only. Root `pnpm check` also runs workspace `tsc`, all tests and packed-consumer checks. For built-in commands, target a workspace: `pnpm --filter admin exec vp build`, `pnpm --filter api exec vp pack`, or `pnpm exec vp test run --maxWorkers=4` for all four test projects after `pnpm build:packages`. Follow [test execution](docs/coding-standards/testing.md#execution): use selected test files while fixing code, then root `pnpm check` once for final validation; it already includes the full suite. `vp run <name>` runs a project script; `vp dev`, `vp test`, `vp build` and `vp pack` invoke built-in tools. The complete development flow stays on root `pnpm dev` through the checkout's service manager.

## Documentation

| Document                                           | Covers                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                             | Instructions for AI coding agents, including which documents each kind of change requires      |
| [CONTRIBUTING.md](CONTRIBUTING.md)                 | Branches, commits, pull requests and local checks                                              |
| [Architecture](docs/architecture.md)               | Workspaces, dependency direction and business modules                                          |
| [Project conventions](docs/conventions.md)         | Imports, file names and where new code goes                                                    |
| [Tooling](docs/tooling.md)                         | Dependencies, lint, format and Turbo                                                           |
| [Coding standards](docs/coding-standards/index.md) | Reusable coding, naming, testing, API, database and frontend rules                             |
| [Admin guide](apps/admin/AGENTS.md)                | Conditional references for application behavior, list queries, table UI and management actions |
| [API development](apps/api/README.md)              | Running the API alone, plus its runtime, database and regression references                    |
| [Deployment](deploy/README.md)                     | Deployment artifacts and their verification limits                                             |
| [CONTEXT.md](CONTEXT.md)                           | Domain terms                                                                                   |
| [PRODUCT.md](PRODUCT.md)                           | Users, purpose, positioning and product principles for design work                             |
