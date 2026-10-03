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

A module is a business capability: who does what to which thing. It keeps one name across contracts and API; Admin organizes code by route rather than by module ([layout](../AGENTS.md#files-and-layout)).

| Module | Owns | Status |
| --- | --- | --- |
| `account` | The signed-in person: `me`, personal settings, first-password status | API: `me`, `updateLocale`, `completePasswordSetup` and `signInOptions` exist; Admin has first-password setup and language selection, other account pages planned |
| `user` | Managing other accounts: create, disable, soft delete, restore | Planned |
| `role` | Roles and the permissions assigned to them | Planned |
| `audit-log` | The read-only operation history | Planned |

- Sign-in, sign-out and password recovery belong to Better Auth, not to a module.
- Before creating a module, confirm the capability does not belong to an existing one.
- A module writes only its own tables and reaches another module's data or operations through that module's services.
- Planned business roles use a UUID primary key for relationships and a separate unique, human-readable `roles.key` for business identification. Administrators supply the key at creation; it uses lowercase English letters, digits and hyphens and is immutable after saving. Localized names do not replace either identifier.

## Internationalization

- Developer-maintained system copy lives in version-controlled JSON language files and ships with the application. There is no administrator-facing editor for system copy.
- Administrator-maintained business translations live in the database and can change without an application release. Custom role names use a language map in a `roles.name` jsonb field, matching their shared edit-and-save workflow without a per-language publishing lifecycle. Other business fields choose storage according to their own requirements.
- Signed-in language preferences belong to the account and persist across device sign-ins. Guest language uses browser memory with an English default; account language takes precedence after sign-in, and browser memory retains the language after sign-out. New accounts default to English.
- Persistence uses the application-owned [user_preferences](../apps/api/src/infra/db/schema/account.table.ts) table with a unique `user_id` foreign key. It contains only `locale`; missing rows resolve to English and the first save creates the row. The `account` module owns it, leaving Better Auth's user schema unchanged.
- Admin uses i18next with react-i18next and JSON resources split by namespace, bundling only English `common` and loading each other language and namespace file on demand, with an instance per router and the [Admin language lifecycle](../apps/admin/AGENTS.md#internationalization). API and contracts currently have no translation runtime. Both system-copy catalogs must pass completeness checks, with English as the runtime fallback. Planned role-name requirements and fallback behavior are recorded in [Product](../PRODUCT.md#capabilities-and-constraints).
- Release language support in database → API → Admin order. Old clients ignore the added output field; the new Admin requires the new API. Application rollback retains the additive preference table and saved data.

## Runtime topology

- The [Node entry](../apps/api/src/node.ts) and the [Workers entry](../apps/api/src/worker.ts) serve the same [Hono app](../apps/api/src/app.ts), which mounts `/api/rpc`, `/api/auth` and `/api/health`.
- Admin calls the API same-origin under `/api`: the Vite dev server proxies it locally, and Caddy or Cloudflare routing does in deployment ([deployment guide](../deploy/README.md)).
