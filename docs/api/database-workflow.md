# API Database Workflow

Reference for changing tables, queries or migrations, or regenerating the auth schema. The rules are in the [database standard](../coding-standards/database.md) and the [API database bindings](#database).

[package.json](../../apps/api/package.json), [drizzle.config.ts](../../apps/api/drizzle.config.ts), the [auth schema](../../apps/api/src/infra/db/schema/auth.table.ts) and [relations](../../apps/api/src/infra/db/relations.ts) are the executable sources for commands, schema and Relations v2 wiring.

## Database

Bindings of the [database standard](../coding-standards/database.md). [Commands](#commands), the [table template](#application-tables) and the [auth-regeneration checklist](#regenerating-the-auth-schema) are in their own sections.

- PostgreSQL 18, Drizzle Relations v2 and the `pg` driver. Tables live in `src/infra/db/schema/<group>.table.ts`; every `defineRelations` call lives in [relations.ts](../../apps/api/src/infra/db/relations.ts).
- Define tables through `pgTableCreator((name) => name, "snake_case")`, so runtime and migration column names match.
- Surrogate primary keys default to ``sql`uuidv7()` ``; time columns use `timestamp({ withTimezone: true })`. Better Auth's `rateLimits.lastRequest` keeps its epoch-millisecond `customType` mapping.
- Inserts use database defaults instead of Drizzle's `$defaultFn`, which never reaches migration SQL. Every `updatedAt` column declares ``$onUpdateFn(() => sql`now()`)``, so Drizzle updates and upserts stamp database time without a setter; an explicit `updatedAt` in `.set()` wins, as in Better Auth's own adapter updates. Sparse layout preferences have the explicit [contract-default exception](#application-tables); SQL still enforces an object and the column default.
- Read entities, such as list rows and details, with `db.query.*`, loading related rows through `with`. Use the core `select` builder for counts, existence checks, aggregates, row locks (`for update`/`for share`) and batched loads. Write with Drizzle `insert`, `update` and `delete`. Raw SQL goes through Drizzle's parameterized `sql` template.
- Declare a descending index column as `.desc().nullsFirst()`: Drizzle Kit renders a bare `.desc()` as `DESC NULLS LAST`, which a default `ORDER BY ... DESC` (nulls first) cannot scan in order. The [audit-log indexes](../../apps/api/src/infra/db/schema/audit-log.table.ts) are the example.
- Migrations connect to PostgreSQL directly, not through Hyperdrive.

## Commands

Run from the repository root.

Run `pnpm build:packages` after installation or shared-package changes before `db:auth` or `db:seed`, which load the built contracts and exceptions. Migration generation/application reads only the database schema and does not need those artifacts.

| Task                                                   | Command                                  | Needs a database                                     |
| ------------------------------------------------------ | ---------------------------------------- | ---------------------------------------------------- |
| Generate a migration from schema changes               | `pnpm --filter api db:generate`          | No                                                   |
| Create an empty migration for data or hand-written SQL | `pnpm --filter api db:generate --custom` | No                                                   |
| Check pending migrations (read-only)                    | `pnpm --filter api db:check`            | Yes                                                  |
| Apply migrations                                       | `pnpm --filter api db:migrate`           | Yes, over a direct connection rather than Hyperdrive |
| Regenerate the Better Auth schema                      | `pnpm --filter api db:auth`              | No                                                   |
| Seed the isolated demo on this branch                  | `pnpm --filter api db:seed:demo`         | Local `tenon_demo`, migrated, templates registered    |
| Seed the first super administrator on `main` only      | `pnpm --filter api db:seed`              | Yes, migrated                                        |

On `demo`, build the shared packages, migrate the dedicated local database and run `pnpm --filter api email:register` before `db:seed:demo`. A rerun verifies the [sample data](runtime.md#demo-database-privileges) and refuses changes to it. Never seed a super administrator in the demo database.

`drizzle.config.ts` also loads `apps/api/.env.local`; an exported variable takes precedence. It refuses to run while a leftover `apps/api/.env` exists, because Drizzle Kit loads that file first and it would win over `.env.local`. Generation reads only the schema and migration snapshots, so it works without `DATABASE_URL` or a running database.

`db:seed` reads `apps/api/.env.local` and the [seed variables](runtime.md#entries), and creates the account pending first-password setup, writing the user and its credential in one transaction so a failed run leaves nothing behind and can be rerun. It exits non-zero without changes, naming the cause, when a super administrator already exists, the email belongs to an existing account, the password is outside 8–128 characters, or a variable is missing or invalid.

## Development readiness

`pnpm --filter api db:check` reads `apps/api/.env.local` (an exported `DATABASE_URL` takes precedence), validates only the PostgreSQL connection URL and checks local migration names against `drizzle.__drizzle_migrations`. It exits zero when all are applied, or non-zero with pending names or a database error. It performs no schema or data writes and needs no auth configuration.

For `APP_ENV=development`, the Node entry runs the same check before creating auth or opening its listener, including every native watch restart. Missing migration metadata means local migrations are pending. The check reads `./drizzle` from the API workspace, as Drizzle Kit does; migration hashes are not a schema-drift gate. Production/test Node startup and the Worker entry are unchanged.

Before editing a watched schema, pause the current development API while preparing its migration. Generate and review the migration, obtain explicit authorization to apply it to the development database, then restart and verify an authenticated read and the affected page. Never auto-migrate or bypass the gate. A healthy `/api/health` alone does not prove session or page readiness.

This is a startup check of generated migration names, not continuous schema monitoring or an ORM/schema comparison. An ungenerated schema edit or manual database drift needs direct investigation. Regression tests cover pending/missing/matched metadata, watch restart and production bypass.

## Changing the schema

1. Edit `apps/api/src/infra/db/schema/<group>.table.ts`; put relations in `apps/api/src/infra/db/relations.ts`.
2. Run `db:generate` and review the SQL it writes under [drizzle/](../../apps/api/drizzle/).
3. Include the new migration with the code change.
4. Apply reviewed migrations with `db:migrate` as a separate step before the API release.

Committed migrations, data migrations and destructive changes follow the [migration rules](../coding-standards/database.md#migrations).

Account last-sign-in adds a nullable timezone-aware `users.last_sign_in_at` schema migration, followed by a separate generated custom migration for max surviving session creation time. The backfill preserves user `updatedAt` and leaves NULL without surviving evidence. Surviving sessions may include password rotations and exclude revoked history, so this is an approximation, not proof of a literal first/last historical sign-in. Verify both migrations on isolated databases; apply them as an explicit migration step before serving the new projections. Application rollback retains the additive column/data.

The [original Role schema](../adr/0003-localized-business-text.md#initial-role-schema-baseline) directly creates the final JSONB names and validator under the user-approved preproduction baseline correction. Fresh database initialization needs no Role-name upgrade files or data conversion. Existing development databases are not modified by this source change. Verify the canonical snapshot against the preceding schema and fresh initialization through the installed Kit command and ORM test fixture.

## Application tables

Use [user_preferences](../../apps/api/src/infra/db/schema/account.table.ts) as the non-auth table example: database-generated UUIDv7, timezone-aware timestamps, named constraints and a real foreign key. Its optional one-to-one user relationship lives in [relations.ts](../../apps/api/src/infra/db/relations.ts). The account module owns language and appearance preferences; Better Auth regeneration does not touch this table. Missing rows return English, system theme, the default blue and completed layout/appearance-option defaults and empty personal Form overrides without creating a row. The first preference save transaction ensures and locks the actor's row, so no account-creation hook or backfill is needed.

Canonical `preferences` JSONB has NOT NULL, an object CHECK and a database default containing `themeMode: "system"` and `tokens.colors.primary: "#245fd4"`. SQL CHECKs require both nested keys, reject JSON null/missing values, and enforce the existing enum/lowercase six-digit HEX domain. The generated additive `20261017155009_fancy_siren` migration adds this column and constraints only. It does not backfill legacy values, reset a table/database or drop old columns. Apply the reviewed migration before the matched API/Admin revision; development application still requires explicit authorization. A code rollback leaves the additive column intact. Old `theme_mode`, `brand_color`, `layout` and `appearance_options` columns remain unused until a later separately authorized destructive migration; there is no compatibility reader.

The remaining current layout, token-policy/root-size/radius, watermark and sparse Form leaves retain their existing shared-contract validation/default exception: one contract-validated business writer and shared browser defaults, with no new writer or SQL query dependency. Expanding to another writer or querying these JSON fields requires the corresponding SQL constraints/defaults first. This consolidates their existing sparse paths, not a wider exception to the database standard.

Both preference writes use one ensure-row/lock/read/atomic-leaf-merge/full-account-ACK transaction. Parameterized `jsonb_set` expressions merge against the locked current JSONB object, preserving omitted and unknown siblings at every level. Form null deletes only its submitted leaf; root-size/tab-height null remain saved Follow-browser/Auto values. Full reset deletes all eight known Form leaves. Public reads complete theme/token/layout/watermark defaults, filter unknown stored keys and reject malformed known values; Form reads stay sparse. Removed flat protocol keys are not aliases and no scalar-to-token storage translation remains.

Appearance writes validate the resulting watermark source before commit, so invalid first writes roll back their provisional row and disjoint changes cannot jointly commit an empty enabled watermark. Valid output needs custom nonblank text, time, or the enabled real nonblank account name; no email fallback. A later empty account name preserves preferences, and locale-only writes remain usable without repairing appearance. Locale is a separate column and every ACK returns complete `currentAccountSchema.shape.preferences` plus locale/account fields. Real PostgreSQL tests cover nested siblings, unknown-key retention, first-row races, Form set/delete, source races, SQL required/null checks and full ACK/account isolation.

Role names use a different, full-map contract: required English, optional supported translations, and no stored null values. The shared `localized_text_is_valid(translations jsonb, min_length integer, max_length integer)` checks every entry's shape/trim/length without depending on a changing locale registry; the API owns supported write keys. Each field configures positive, ordered bounds in its CHECK; Role uses `localized_text_is_valid(name, 1, 64)`. Invalid/NULL bounds and invalid/NULL maps return false. A nullable whole field uses `field IS NULL OR localized_text_is_valid(field, min_length, max_length)`. See the [reuse examples and initialization boundary](../adr/0003-localized-business-text.md#reusable-database-validation).

Explicit-value expression indexes reserve names per language, including deleted roles. Updates merge text and delete requested optional keys atomically against the current column, preserving omitted languages; reads return the full map unchanged. Audit deletion values remain null in the log only.

Stored layout reads project only the current contract's fields, dropping unknown keys from responses while preserving them in JSONB. This keeps accounts readable after a layout field is removed or the API is rolled back. Known fields still require valid values; preference write inputs reject unknown fields at both levels.

Passkeys add the `passkeys` table through the generated `20261015085721_tranquil_joseph` migration, which only creates the table, its index and foreign key; no existing row changes. Apply it before the matched API/Admin release. Rolling back the code leaves an unused table; dropping it is a separate destructive step that needs approval.

Edit versions add `users.version` and `roles.version`, `integer NOT NULL DEFAULT 0`, through the generated `20261112093705_tranquil_mulholland_black` migration; existing rows take 0 without a data migration. Apply it before the matched API/Admin release. Rolling back the code leaves both columns; dropping them is a separate destructive step that needs approval.

Audit security events make `audit_logs.actor_id` nullable through the generated `20261014105342_cloudy_adam_warlock` migration. Apply it before the matched API/Admin release. Existing records, indexes and the foreign key remain intact; failed known-account sign-ins use a null actor and a user target. Application rollback retains nullability and records; old readers need the matching nullable-actor contract.

## Regenerating the auth schema

`pnpm --filter api db:auth` rewrites `apps/api/src/infra/db/schema/auth.table.ts` with output that does not follow the project rules. After each regeneration, reapply the normalization listed in that file's header, then run `db:generate` and review the SQL before migrating:

1. Database-generated UUIDv7 primary keys and UUID `userId` foreign keys.
2. `timestamp with time zone` for every date. Better Auth's numeric `lastRequest` keeps the `customType` that converts epoch milliseconds to and from an ISO timestamp while the column stays `timestamp with time zone`.
3. Database defaults in place of JavaScript insert defaults. Keep Better Auth's generated update hook on `updatedAt`, rewritten as ``$onUpdateFn(() => sql`now()`)``.
4. The `pgTableCreator((name) => name, "snake_case")` table factory and normalized index names. Keep the factory: the installed Drizzle runtime and Kit no longer accept a `casing` option.
5. Generated relations moved to `relations.ts`.
6. Retain the declared `lastSignInAt` additional field with `input: false` and a nullable timezone-aware column; the last native security hook owns subsequent stamps in the successful sign-in audit transaction.
7. Retain required default-false `users.two_factor_enabled` and normalize `two_factors`: UUIDv7 ID, UUID cascading user foreign key, encrypted secret/backup-code text, database defaults for verification/failure count, timezone-aware nullable lock time and normalized indexes. TOTP verification and the enabled flag are separate: email-only accounts deliberately retain an unverified TOTP row for backup codes and lockout. Keep relations in `relations.ts` and review an additive migration before application.
8. Normalize `passkeys`: UUIDv7 `id`, UUID `user_id` with the named cascading foreign key `passkeys_user_id_fkey` and the index `passkeys_user_id_idx`, the unique `credential_id` constraint `passkeys_credential_id_key`, `counter integer not null`, `backed_up boolean not null`, a nullable `name` and `created_at timestamp with time zone not null default now()`. Keep its relation in `relations.ts` and review the additive migration before application.
9. Retain the declared `version` additional field with `input: false` and an `integer NOT NULL DEFAULT 0` column; [edit versions](../adr/0005-edit-versions.md) own its writers.
