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
pnpm --filter api db:migrate
pnpm --filter api db:seed
pnpm dev
```

The seed creates the first super administrator from the `SUPER_ADMIN_*` values in `apps/api/.env.local`. Set an initial `SUPER_ADMIN_PASSWORD` of 8 to 128 characters first; the account replaces it at its first sign-in.

Admin listens on port 16000 and proxies `/api` to the API on port 16500. `/api/health` returns the configured version and commit. The initial application shell loads the current session; account screens belong to subsequent requirements.

## Checks and builds

Export `DATABASE_URL` in the shell before running checks. Its PostgreSQL role must be able to create and drop databases: each test run creates, migrates and removes a separate temporary database. The database named by that URL is not migrated by tests.

```sh
pnpm check
pnpm build
```

Checks cover formatting, lint, all workspace types, real PostgreSQL integration, and the Wrangler bundle in Miniflare. Admin builds to `apps/admin/dist/client/index.html`; the API build is a Wrangler dry run. Tests and builds require no deployed Cloudflare environment.

## Documentation

| Document                                           | Covers                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                             | Instructions for AI coding agents, including which documents each kind of change requires |
| [CONTRIBUTING.md](CONTRIBUTING.md)                 | Branches, commits, pull requests and local checks                                         |
| [Architecture](docs/architecture.md)               | Workspaces, dependency direction and business modules                                     |
| [Project conventions](docs/conventions.md)         | Imports, file names and where new code goes                                               |
| [Tooling](docs/tooling.md)                         | Dependencies, lint, format and Turbo                                                      |
| [Coding standards](docs/coding-standards/index.md) | Reusable coding, naming, testing, API, database and frontend rules                        |
| [API development](apps/api/README.md)              | Running the API alone, plus its runtime, database and regression references               |
| [Deployment](deploy/README.md)                     | Deployment artifacts and their verification limits                                        |
| [CONTEXT.md](CONTEXT.md)                           | Domain terms                                                                              |
| [PRODUCT.md](PRODUCT.md)                           | Users, purpose, positioning and product principles for design work                        |
