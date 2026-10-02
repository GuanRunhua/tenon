# Architecture

Read before adding a module or package, or a dependency between workspaces.

## Workspaces and release units

| Workspace | Role | Release |
| --- | --- | --- |
| `apps/admin` | TanStack Start SPA | Built and released on its own |
| `apps/api` | Hono, oRPC, Better Auth and Drizzle on Node and Cloudflare Workers | Built and released on its own |
| `packages/contracts` | oRPC contracts, Zod schemas, errors and the permission catalog | Consumed as source by both apps |

Because Admin and API ship separately, contract changes follow the [compatibility rules](coding-standards/api-design.md#compatibility).

## Dependency direction

```text
packages/contracts  <-  apps/api
packages/contracts  <-  apps/admin
```

- Admin and API never import each other; every type Admin needs comes from contracts.
- Contracts depends on no app and on none of `drizzle-orm`, `better-auth`, `hono` or `pg`, so it stays browser-safe.
- Database and authentication code stay in API; UI stays in Admin. Extract one into `packages/*` when a second consumer appears, keeping its internal layout.
- Two layers enforce the direction: dependency declarations in each `package.json` (pnpm rejects undeclared imports) and each workspace's `no-restricted-imports` in its `.oxlintrc.json`. [Tooling](tooling.md#lint) covers changing those rules safely.

## Business modules

A module is a business capability: who does what to which thing. It keeps one name across contracts, API and Admin ([module layout](conventions.md#module-layout)).

| Module | Owns | Status |
| --- | --- | --- |
| `account` | The signed-in person: `me`, personal settings, first-password status | `me` exists |
| `user` | Managing other accounts: create, disable, soft delete, restore | Planned |
| `role` | Roles and the permissions assigned to them | Planned |
| `audit-log` | The read-only operation history | Planned |

- Sign-in, sign-out and password recovery belong to Better Auth, not to a module.
- Before creating a module, confirm the capability does not belong to an existing one.
- A module writes only its own tables and reaches another module's data or operations through that module's services.

## Runtime topology

- The [Node entry](../apps/api/src/node.ts) and the [Workers entry](../apps/api/src/worker.ts) serve the same [Hono app](../apps/api/src/app.ts), which mounts `/api/rpc`, `/api/auth` and `/api/health`.
- Admin calls the API same-origin under `/api`: the Vite dev server proxies it locally, and Caddy or Cloudflare routing does in deployment ([deployment guide](../deploy/README.md)).
