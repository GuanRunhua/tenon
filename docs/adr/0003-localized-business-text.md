# 0003: Localized business text

Status: Accepted, 2026-10-11.

## Scope and decision

Role names are the first complete consumer of shared localized-text schemas and a reactive Admin resolver. Only English and Simplified Chinese are supported in this release. No translated-name sorting, additional entity or language, translation workflow, or dynamic i18next business dictionary is introduced.

This replaces R19 of the archived 10-07-roles task: two physical name columns were chosen when two languages and the existing text-only keyword helper drove the design. The new premise is an extensible map and shared resolution, with explicit acceptance of keyword-helper and per-language index maintenance. A third language is not part of this decision. Translation tables would add relations and joins without an existing per-translation workflow requirement.

Fixed interface copy stays in the typed i18next catalogs. Query records retain their complete business maps; Admin resolves values from its current router provider instead of synchronizing those records into another translation store.

## Signatures

- Database: `roles.name jsonb NOT NULL`; `roles_name_check` calls immutable `localized_text_is_valid(name, 1, 64)`.
- Explicit-name indexes retain `roles_name_en_key` and `roles_name_zh_key`, using `lower(name->>'en')` and `lower(name->>'zh-CN')` over active and deleted rows.
- Reads: Role and User role summaries carry `name: { en: string; "zh-CN"?: string }`.
- Create: `{ key, name, permissions }`; update: `{ roleId, name: { en?: string; "zh-CN"?: string | null }, permissions }`.
- Write acknowledgements remain `{ roleId }`.
- Keyword declaration: `name: { valueType: VALUE_TYPES.TEXT, keyword: "localizedText" }`, physically mapped to the query's JSONB column alias.
- Admin: `const localize = useLocalizedText(); localize(role.name)`.

## Boundary contracts

English is required. Role inputs preserve trim and 1–64 character validation; reads validate and return the complete map without normalization, fallback materialization or locale selection. Unsupported write keys and nested/non-string values fail validation. Shared canonical full/patch schemas own the shape; Role schemas use `.extend` for their value constraints. Inferred types come from those schemas.

Update is a language patch: omission retains, supplied text replaces, and optional `null` deletes the stored key. English cannot be cleared. Outer `name` remains required, and `{}` supports permission-only saves. Inputs show actual translations, normalize before comparing to the initial map, omit unchanged/reverted/trim-only values, and send `null` only when clearing a populated optional translation. Persist no JSON null values.

Writes retain existing locks/savepoints and atomically merge text/delete keys against the current SQL column. Different-language updates survive; same-language updates retain last-save-wins behavior. New audits record actual `name.en`/`name.zh-CN` changes; audit deletion uses null, while historical audit JSON remains untouched.

Uniqueness compares explicitly supplied values in the same language, including deleted roles. Missing Chinese reserves no Chinese name. Display fallback may produce homonyms; UUIDs remain identity, and Role keys identify ambiguous selections.

The resolver follows the router instance's configured language order and then required English. Language switching resolves the cached map without locale query parameters or new translation requests. The existing signed-in locale save still invalidates the Router and may refresh the same locale-free list through its ordinary query lifecycle; this decision does not change that behavior. Literal business text, including `{{...}}`, `$t(...)` and HTML-looking strings, stays literal. Retained feedback resolves maps when rendered. Existing off-page picker snapshots retain their current lifetime.

Keyword matches key OR any translation value through alias-aware `EXISTS`/`jsonb_each_text`; keys/serialization syntax do not match by themselves. Existing wildcard/backslash escaping, count/rows/retry scope and ordinary text keywords remain unchanged. This keyword mode enables neither field filtering nor sorting; sorting remains key/createdAt. A future language still needs matched schemas/catalogs and an explicit-name unique index before it is writable.

## Reusable database validation

Accepted follow-up, 2026-10-13: `localized_text_is_valid(translations jsonb, min_length integer, max_length integer)` is the shared stored-map validator. Each field supplies inclusive character bounds in its CHECK instead of defining an entity-specific function:

```sql
CHECK (localized_text_is_valid(name, 1, 64))
CHECK (localized_text_is_valid(title, 1, 200))
CHECK (description IS NULL OR localized_text_is_valid(description, 1, 2000))
```

Whole-field optionality belongs to column nullability and its CHECK, as in the description example. A present map always requires English; every entry must be a nonempty string satisfying the existing `btrim` rule and `char_length` bounds. Optional translations are absent keys, never JSON null. The API owns supported write locales; the database function does not read a changing locale registry. Unique indexes remain field-owned.

Both bounds are required: `min_length >= 1` and `max_length >= min_length`. Invalid/NULL bounds, SQL NULL maps and malformed roots/entries return `false`, never SQL NULL that PostgreSQL CHECK would permit. The function is immutable, parallel-safe and deliberately not STRICT. Role behavior retains its 1–64 bounds. New field bounds change that field's CHECK arguments; changes to shared map semantics affect every consumer.

## Validation and errors

| Condition                                                              | Result                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Missing/blank English, invalid map/patch/value or unsupported language | BAD_REQUEST with normal validation issues; no mutation                                      |
| Optional translation cleared                                           | Key absent on read; display uses English fallback                                           |
| Explicit active name collision                                         | Existing ROLE_NAME_TAKEN with locale                                                        |
| Explicit deleted-name reservation                                      | Existing ROLE_NAME_BELONGS_TO_DELETED_ROLE with roleId/locale                               |
| Missing Chinese whose fallback matches another explicit Chinese name   | Allowed                                                                                     |
| Invalid database shape/string/trim/length                              | CHECK failure                                                                               |
| Nested known string validation path                                    | Exact registered `name.en`/`name.zh-CN` control; unknown/root/numeric paths stay form-level |

Existing access-state precedence, permission dependencies, membership locking, semantic race fallback and business audit transactions remain in force.

## Good, base and bad cases

- Good: rename English while retaining Chinese; a concurrent Chinese edit also survives.
- Base: `{ en: "Editor" }` displays Editor in Chinese and leaves the Chinese edit input empty.
- Bad: treating an omitted language as deletion, searching JSON serialization, or persisting a stale whole-map snapshot.

## Required checks

Schema/source/packed inference and strict absence assertions cover full maps and patches. Real PostgreSQL tests cover physical constraints, explicit-only uniqueness/deleted reservations, fresh schema initialization, atomic concurrent edits, aliases/count/retries, conflicts and audits. Node and real Worker flows cover the new Role/User shapes.

Mounted Admin tests cover actual-value inputs, semantic diff/clear, exact nested errors, provider isolation, language-reactive table/feedback/aria, literal text, name-column preferences and UUID/key selection. Ego checks the concrete bilingual management flow. The name column uses the default id `name`; preferences saved under the former `nameEn` id are not migrated, consistent with the preproduction baseline.

## Wrong versus correct

Wrong: `name::text ILIKE $pattern` searches JSON keys and serialization.

Correct: `EXISTS (SELECT 1 FROM jsonb_each_text(name) AS translated(locale, value) WHERE translated.value ILIKE $pattern)` searches explicit values with the existing escaped bound pattern.

Wrong: read a whole name map in JavaScript and overwrite it after editing one language.

Correct: merge the text patch and remove deletion keys atomically against the current SQL column, keeping existing row locks and audit transaction.

## Initial Role schema baseline

The project has not been deployed, and its data is test-only. The user explicitly chose fresh initialization instead of a legacy-name migration. The original Role-creation SQL and snapshot define required `name jsonb`, its validator, CHECK and explicit-value indexes directly. `localized_text_is_valid(jsonb, integer, integer)` is created in that same file before the table references it; later tables can reuse it. The three pending transition files and their legacy-upgrade regression are removed; no backfill, conversion, transition guard or recovery workflow is included. The shared-validator follow-up also synchronizes that CHECK expression in subsequent cumulative snapshots without changing unrelated schema metadata.

This is a user-approved preproduction correction to the original Role baseline, including its validator in the schema file. It is a scoped exception to committed-migration immutability and separate hand-written SQL, not a change to the general rules for released databases. Earlier Auth/account/audit schema files, Role identities and relationships remain intact.

Fresh disposable databases exercise the installed Kit command, the existing ORM fixture and physical Role/router regressions. Current development/test databases are not reset or modified by this source change. Already-applied initialization files are not replayed, so their databases do not automatically gain the shared function. A database already storing JSONB Role names retains its equivalent installed Role check; using the new function requires the revised schema. Databases initialized with the previous split-name test schema still require separate fresh initialization before running the updated application. This task adds no reset tooling or existing-database application step.
