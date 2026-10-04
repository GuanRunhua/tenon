# API Database Workflow

Reference for changing tables, queries or migrations, or regenerating the auth schema. The rules are in the [database standard](../coding-standards/database.md) and the [API database bindings](../../apps/api/AGENTS.md#database).

[package.json](../../apps/api/package.json), [drizzle.config.ts](../../apps/api/drizzle.config.ts), the [auth schema](../../apps/api/src/infra/db/schema/auth.table.ts) and [relations](../../apps/api/src/infra/db/relations.ts) are the executable sources for commands, schema and Relations v2 wiring.

## Commands

Run from the repository root.

Run `pnpm build:packages` after installation or shared-package changes before `db:auth` or `db:seed`, which load the built contracts and exceptions. Migration generation/application reads only the database schema and does not need those artifacts.

| Task | Command | Needs a database |
| --- | --- | --- |
| Generate a migration from schema changes | `pnpm --filter api db:generate` | No |
| Create an empty migration for data or hand-written SQL | `pnpm --filter api db:generate --custom` | No |
| Apply migrations | `pnpm --filter api db:migrate` | Yes, over a direct connection rather than Hyperdrive |
| Regenerate the Better Auth schema | `pnpm --filter api db:auth` | No |
| Seed the first super administrator | `pnpm --filter api db:seed` | Yes, migrated |

`drizzle.config.ts` also loads `apps/api/.env.local`; an exported variable takes precedence. It refuses to run while a leftover `apps/api/.env` exists, because Drizzle Kit loads that file first and it would win over `.env.local`. Generation reads only the schema and migration snapshots, so it works without `DATABASE_URL` or a running database.

`db:seed` reads `apps/api/.env.local` and the [seed variables](runtime.md#entries), and creates the account pending first-password setup. It exits non-zero without changes, naming the cause, when a super administrator already exists, the email belongs to an existing account, the password is outside 8–128 characters, or a variable is missing or invalid.

## Changing the schema

1. Edit `apps/api/src/infra/db/schema/<group>.table.ts`; put relations in `apps/api/src/infra/db/relations.ts`.
2. Run `db:generate` and review the SQL it writes under [drizzle/](../../apps/api/drizzle/).
3. Include the new migration with the code change.
4. Apply reviewed migrations with `db:migrate` as a separate step before the API release.

Committed migrations, data migrations and destructive changes follow the [migration rules](../coding-standards/database.md#migrations).

## Application tables

Use [user_preferences](../../apps/api/src/infra/db/schema/account.table.ts) as the non-auth table example: database-generated UUIDv7, timezone-aware timestamps, named constraints and a real foreign key. Its optional one-to-one user relationship lives in [relations.ts](../../apps/api/src/infra/db/relations.ts). The account module owns language preferences; Better Auth regeneration does not touch this table. Missing rows use English until the first atomic upsert, so no account-creation hook or backfill is needed.

## Regenerating the auth schema

`pnpm --filter api db:auth` rewrites `apps/api/src/infra/db/schema/auth.table.ts` with output that does not follow the project rules. After each regeneration, reapply the normalization listed in that file's header, then run `db:generate` and review the SQL before migrating:

1. Database-generated UUIDv7 primary keys and UUID `userId` foreign keys.
2. `timestamp with time zone` for every date. Better Auth's numeric `lastRequest` keeps the `customType` that converts epoch milliseconds to and from an ISO timestamp while the column stays `timestamp with time zone`.
3. Database defaults in place of JavaScript update defaults.
4. The `pgTableCreator((name) => name, "snake_case")` table factory and normalized index names. Keep the factory: the installed Drizzle runtime and Kit no longer accept a `casing` option.
5. Generated relations moved to `relations.ts`.
