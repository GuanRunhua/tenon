# Tenon

Single-tenant admin foundation: a TanStack Start SPA (`apps/admin`), a Hono/oRPC API on Node and Cloudflare Workers (`apps/api`), and shared contracts (`packages/contracts`).

## Start here

- Check for `AGENTS.local.md` next to this file. If present and not already in context, read it in full and apply it alongside these rules.
- Your tool may have loaded only this file. Before reading or editing files in a workspace, read that workspace's `AGENTS.md`.
- Before a change, read every document that [Read before changing](#read-before-changing) lists for it. Paths are relative to the repository root.

## Workspaces

| Path | Responsibility | Rules |
| --- | --- | --- |
| `apps/admin` | TanStack Start SPA; consumes contracts | [apps/admin/AGENTS.md](apps/admin/AGENTS.md) |
| `apps/api` | Hono/oRPC API: authentication, authorization, persistence | [apps/api/AGENTS.md](apps/api/AGENTS.md) |
| `packages/contracts` | Browser-safe schemas, RPC contracts, permissions | [packages/contracts/AGENTS.md](packages/contracts/AGENTS.md) |

## Invariants

1. Contract-first: API changes start in `packages/contracts`, then `apps/api` implements them and `apps/admin` consumes them.
2. `apps/admin` and `apps/api` never import each other; both use only the public exports of `@tenon/contracts`, which stays browser-safe.
3. API code runs on Node and Cloudflare Workers. Runtime dependencies come from context, never from module top level.
4. Every procedure declares its access level once. The API makes the final authorization decision; UI visibility grants nothing.
5. Pin dependency versions exactly. A new dependency needs a stated reason; API and contracts dependencies must run on workerd.
6. Regenerate `apps/admin/src/route-tree.gen.ts` through its tooling rather than editing it. Add a new migration under `apps/api/drizzle/` rather than modifying a committed one.
7. A change is done when root `pnpm check` passes; build, deployment or Worker changes also pass `pnpm build` and the Admin Wrangler dry run in [deploy/README.md](deploy/README.md#cloudflare-build-validation). Report each check you could not run and its missing prerequisite.

## Read before changing

| Change | Read |
| --- | --- |
| Any code | [general](docs/coding-standards/general.md), [naming](docs/coding-standards/naming.md), [TypeScript](docs/coding-standards/typescript.md), [project conventions](docs/conventions.md) |
| New or changed behavior, or tests | [testing](docs/coding-standards/testing.md) |
| RPC procedure, schema, error code, permission or access, as producer or consumer | [contracts rules](packages/contracts/AGENTS.md), [API design](docs/coding-standards/api-design.md) |
| Tables, queries, migrations, auth schema regeneration | [database standard](docs/coding-standards/database.md), [database workflow](docs/api/database-workflow.md) |
| API runtime entries, configuration, auth setup, logging | [API runtime](docs/api/runtime.md) |
| Any API behavior | [API regression checks](docs/api/regression-checks.md) |
| UI | [frontend standard](docs/coding-standards/frontend.md), [product context](PRODUCT.md) |
| New module or package, new cross-workspace dependency | [architecture](docs/architecture.md) |
| Dependencies; TypeScript, lint, format or Turbo configuration | [tooling](docs/tooling.md) |
| Branches, commits, PRs | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Deployment files or deployment behavior | [deploy/README.md](deploy/README.md) |
| Domain terms | [CONTEXT.md](CONTEXT.md) |

## Commands

Run from the repository root, using Node from `.node-version` and pnpm from `package.json#packageManager`.

| Task | Command |
| --- | --- |
| Install | `pnpm install --frozen-lockfile` |
| Develop | `pnpm dev` |
| Quality gate | `pnpm check` |
| Build | `pnpm build` |
| Typecheck only | `pnpm exec turbo run typecheck` |
| One test file | `pnpm --filter <admin\|api\|@tenon/contracts> exec vitest run <path-inside-package>` |
| Generate a migration | `pnpm --filter api db:generate` |

API tests, and therefore `pnpm check`, need `DATABASE_URL` exported in the shell. It must point at a PostgreSQL 18 server whose role can create and drop databases; each run creates and removes its own temporary database. Tests do not load `.env` files.

## Boundaries

- Always: stay within the task's scope; update the owning document in the same change as a rule or architecture change, and add any new document to the reading table above.
- Ask first: adding a dependency; adding Git hooks, CI or dependency automation; destructive schema changes; changing lint, formatter, TypeScript or Turbo policy; resolving a conflict between rules, or between a rule and a requirement.
- Never: push, publish or deploy without explicit authorization (commit authorization is not push authorization); modify other worktrees or other contributors' changes; commit `.env`, `.dev.vars` or secrets; bypass a check with suppressions, skipped tests or casts.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
