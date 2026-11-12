# Database

Applies to relational schemas, queries and migrations. Examples use PostgreSQL.

## Schema

- Put defaults and constraints in the database (`DEFAULT`, `NOT NULL`, `UNIQUE`, `CHECK`, foreign keys) so every writer obeys them. Defaults that exist only in ORM code never reach migration SQL.
- Back every relation with a real foreign key. Model many-to-many relations as an explicit join table with two foreign keys.
- Let the database generate surrogate primary keys; prefer time-ordered UUIDs such as UUIDv7. A natural composite primary key needs no surrogate, as with `user_roles` and the [request idempotency records](../adr/0004-request-idempotency.md#records-and-transactions).
- Store every point in time as `timestamp with time zone`.
- Stamp `updated_at` with database time through one update hook in the ORM schema, not a setter in each update statement; a statement that sets it explicitly overrides the hook.

## Naming

| Item                    | Rule                                                            | Example               |
| ----------------------- | --------------------------------------------------------------- | --------------------- |
| Tables                  | Plural snake_case                                               | `users`, `user_roles` |
| Columns                 | snake_case                                                      | `created_at`          |
| Foreign-key columns     | `<singular table>_id`                                           | `user_id`             |
| Indexes and constraints | `<table>_<column>_<kind>`, kind `idx`, `key`, `check` or `fkey` | `users_email_key`     |

Table names are plural because `user` is a reserved word in PostgreSQL.

## Queries

- Select only the columns an operation needs. Output filtering at the API boundary is the last safeguard, not a reason to over-select.
- When several writes must succeed or fail together, the caller opens the transaction and passes it to every function that takes part.
- Pass every value as a query parameter; never concatenate input into SQL.
- Use `NOT EXISTS` for exclusion subqueries: a NULL in a `NOT IN` list makes the whole predicate NULL.
- Join a related table when the result needs its columns through a to-one relation. Filter by related rows with `EXISTS`: it only tests for a match, so a one-to-many relation never multiplies result rows.
- Write filters such as soft-delete conditions explicitly in each query rather than injecting them through a global hook.
- Build a correlated subquery with the query builder, such as `exists(db.select()…where(eq(inner.parentId, outer.id)))`, and place that in the `sql` template. In the selected fields of a single-table query Drizzle writes columns interpolated directly into a `sql` template without their table names, so `where "email_message_id" = "id"` compares the inner table with itself and matches nothing.

## Migrations

- Generate migrations from the schema, review the SQL, and commit it with the code change. A committed migration is never edited; correct it with a new migration.
- Write a data migration or other hand-written SQL as its own migration.
- Run migrations as a separate step before releasing the application, over a direct database connection. Application startup and request handling never run migrations.
- Spread a destructive change over two releases: first add the new structure while old code still works, then remove the old structure after the old version is gone.
- The undeployed Role-creation baseline has a user-approved, scoped correction, recorded in the [localized business text decision](../adr/0003-localized-business-text.md#initial-role-schema-baseline): its original SQL/snapshot define the final schema directly, including the validator. This exception to committed-file immutability and separate hand-written SQL does not change the general rules or authorize modifying existing databases.
