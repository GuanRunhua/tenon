# Tenon

**A typed, contract-first admin foundation for single-organization back offices.** Sign-in, accounts, users, roles, permissions and an audit trail come built in, so a team starts on its own business modules from day one.

The React admin and the API share one typed oRPC contract, so a change starts in one place and the compiler finds every consumer. The same API runs on Node and on Cloudflare Workers.

> A _tenon_ is the projecting half of a mortise-and-tenon joint: the part other pieces are built onto.

## Why Tenon

- **Contract first, typed end to end.** Procedures, schemas, errors and permissions live in shared packages. The API implements them and the Admin consumes them through a generated client, with nothing written twice.
- **The server decides, and records.** Every procedure declares its access policy, the API makes the final authorization decision, and every management write lands in the operation log. Hiding a button grants nothing.
- **One API, two runtimes.** One Hono app runs on Node (VPS or Docker) and on Cloudflare Workers with Hyperdrive.
- **Copy and own.** Fork it, rename it and maintain your copy. There is no upstream framework to stay compatible with.

## Features

### Sign-in and account security

- Email and password sign-in, first-password setup for administrator-created accounts, and password recovery by email
- Optional two-factor authentication: authenticator app (TOTP), emailed codes and single-use backup codes
- Passkeys as a full sign-in method, with autofill on the sign-in form
- My account: profile, password change, signed-in devices with remote sign-out, and the account's own security history

### Users, roles and permissions

- Users: create, rename, disable, soft-delete and restore, reset sign-in methods and sign out every device, with welcome and password reset emails
- Roles with immutable keys and English and Chinese names; a user's permissions are the union of their roles
- Navigation, row menus and dialogs filtered by permission, and enforced again by the API through CASL abilities
- Undo after a delete, and each user's or role's history in a drawer beside the list

### Audit and email

- An operation log of every management write and sign-in outcome, with filters, search and a field-level change view; records are read-only
- An email delivery log updated by Resend webhook events, such as delivered, bounced and marked as spam; message bodies are never stored
- Localized, versioned email templates pre-rendered with React Email, with a template browser and test sends

### Admin experience

- English and Simplified Chinese, saved to each account
- Four complete themes, light and dark mode, custom brand colours, six navigation layouts, page tabs that keep each page's address and scroll position, and an optional watermark
- The Tenon kit: configuration-driven tables with filters, column settings and editable rows; forms with 18 field types, dialog, drawer and step forms; descriptions, trees, charts and more, all shown on demo pages
- Idempotent writes and edit-version checks, so retries and concurrent edits cannot overwrite each other silently
- Desktop and mobile layouts, 44px touch targets and reduced-motion support

## Tech stack

| Layer    | Built with                                                                                                                          |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Admin    | React 19 with React Compiler, TanStack Start (SPA mode), Router, Query, Form and Table, Base UI, shadcn/ui, Tailwind CSS 4, i18next |
| API      | Hono, oRPC, Better Auth, Drizzle ORM, PostgreSQL 18, Resend                                                                         |
| Shared   | Zod 4, CASL, React Email                                                                                                            |
| Runtimes | Node 26, Cloudflare Workers                                                                                                         |
| Tooling  | pnpm, Turborepo, Vite+ (Vite, Vitest, lint and format), TypeScript 7                                                                |
| Testing  | Vitest Browser Mode on Playwright Chromium, integration tests against real PostgreSQL, Miniflare for the Worker build               |

## Repository layout

```text
apps/
  admin/             TanStack Start single-page admin
  api/               Hono and oRPC API for Node and Cloudflare Workers
packages/
  contracts/         oRPC contracts, Zod schemas and the permission catalog
  exceptions/        Error registry and browser-safe error payloads
  email-templates/   Localized, pre-rendered email templates
deploy/              VPS (Docker Compose and Caddy) and Cloudflare deployment files
docs/                Architecture, coding standards, decision records and component contracts
```

Admin and API never import each other; both depend only on the public exports of the shared packages. [Architecture](docs/architecture.md) explains the dependency direction and how business modules are added.

## Getting started

You need the Node version in `.node-version`, the pnpm version in `package.json` and PostgreSQL 18.

1. Create a dedicated application database, then install and copy the environment file:

   ```sh
   pnpm install
   cp apps/api/.env.example apps/api/.env.local
   ```

2. In `apps/api/.env.local`, set the database URL, a random authentication secret and the first super administrator's `SUPER_ADMIN_*` values. The initial `SUPER_ADMIN_PASSWORD` must be 8 to 128 characters; the account replaces it at its first sign-in.
3. Build the shared packages, migrate, seed and start:

   ```sh
   pnpm build:packages
   pnpm --filter api db:migrate
   pnpm --filter api db:seed
   pnpm dev
   ```

4. Open `http://localhost:16000` and sign in as the super administrator.

Admin listens on port 16000 and proxies `/api` to the API on port 16500. `/api/health` returns the configured version and commit.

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

## Deployment

[deploy/README.md](deploy/README.md) prepares two targets: a VPS with Docker images, Compose and Caddy, and Cloudflare, with the API on Workers and the Admin as static assets. It also lists what has and has not been verified.

## Project status

The first phase is complete: sign-in and account security, users, roles and permissions, the operation log and email delivery. No production environment has been deployed yet. Multi-tenancy, hard deletion and content management are out of scope.

## Documentation

| Document                                           | Covers                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [AGENTS.md](AGENTS.md)                             | Instructions for AI coding agents, including which documents each kind of change requires      |
| [CONTRIBUTING.md](CONTRIBUTING.md)                 | Branches, commits, pull requests and local checks                                              |
| [Architecture](docs/architecture.md)               | Workspaces, dependency direction and business modules                                          |
| [Project conventions](docs/conventions.md)         | Imports, file names and where new code goes                                                    |
| [Tooling](docs/tooling.md)                         | Dependencies, lint, format and Turbo                                                           |
| [Coding standards](docs/coding-standards/index.md) | Reusable coding, naming, testing, API, database and frontend rules                             |
| [Decision records](docs/adr/)                      | Errors, list queries, localized text, request idempotency and edit versions                    |
| [Admin guide](apps/admin/AGENTS.md)                | Conditional references for application behavior, list queries, table UI and management actions |
| [API development](apps/api/README.md)              | Running the API alone, plus its runtime, database and regression references                    |
| [Deployment](deploy/README.md)                     | Deployment artifacts and their verification limits                                             |
| [CONTEXT.md](CONTEXT.md)                           | Domain terms                                                                                   |
| [PRODUCT.md](PRODUCT.md)                           | Users, purpose, positioning and product principles for design work                             |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for branches, commits and checks. The repository is set up for work with AI coding agents: [AGENTS.md](AGENTS.md) at the root and in each workspace names the documents each kind of change must follow.

## License

[MIT](LICENSE)
