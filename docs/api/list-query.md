# List-query regression checks

## Existing regression sources

| Test | Coverage to preserve |
| --- | --- |
| [list-query.base.test.ts](../../apps/api/src/infra/list-query/list-query.base.test.ts) | The [list-query contract](#list-query-contract), including related keyword fields on core and aliased queries and REFERENCE mappings/operators |

## List-query contract

### Scope

Apply these checks when adding a list procedure, changing its declaration or column mapping, or changing query compilation and pagination. The [API design standard](../coding-standards/api-design.md#list-queries) owns the wire policy; [contracts declarations](../../packages/contracts/AGENTS.md#list-declarations) and [API integration](../../apps/api/AGENTS.md#list-queries) own their respective boundaries.

### Signatures

`createSearchConfig(config)` derives the field metadata and operation input/output schemas, including checked per-mode schemas. `createListQuery(config, originalTable, columns)` retains that concrete type and exposes `compile(input)` plus both pagination methods; the caller selects with validated request `pagination`:

```ts
compile(input) => { where: (table) => SQL, orderBy: (table) => SQL[] }
paginateOffset(input, {
  scope: (table) => SQL | undefined,
  count: (where) => PromiseLike<number>,
  rows: ({ where, orderBy, limit, offset }) => PromiseLike<Item[]>,
})
paginateCursor(input, {
  scope: (table) => SQL | undefined,
  rows: ({ where, orderBy, limit, cursorValue }) =>
    PromiseLike<{ item: Item; cursorValue: unknown }[]>,
  exists: (where) => PromiseLike<boolean>,
})
```

The callback types live in [list-query.types.ts](../../apps/api/src/infra/list-query/types/list-query.types.ts); every `scope`, `where` and `cursorValue` is evaluated with the query's original or aliased table. Each pagination call requires an explicit module-owned scope; returning undefined means no extra restriction, while omitting the property is a type error. Pagination combines scope with the search expression before count/rows/retry/cursor-existence paths diverge; services execute the complete supplied `where`. The lower-level `compile(input)` remains search-only.

The factory's `const Fields extends SearchFields<NoInfer<Item>>` keeps item keys/output types authoritative, rejects inline/predeclared extra keys and restricts defaultSort to enabled keys. Ordinary keyword eligibility allows nullable/optional strings and string enums, while localizedText permits flat string maps with required English and no filter/sort; the API proves text/JSONB physical compatibility respectively. Enum choices/nullability derive from the item schema through supported public APIs. `FilterField` remains derived compiler metadata; `createFilterTreeSchema` validates incoming expressions.

### Request and response

Use the config's input schema before compilation and its output schema at the operation boundary. Omitted/explicit offset normalize identically; explicit cursor distinguishes the first request without anchors. Reject cross-mode positions, both anchors and unknown modes. Keyword trims input, treats blank as absent and matches configured keyword fields case-insensitively; `%`, `_` and backslash are literal. Independent keyword and one validated field expression combine with service scope. Admin ordinary/RQB source ownership remains in the Admin guide rather than separate API quick predicates.

Numeric ranges include both endpoints; API instant ranges include the start and exclude the end, retaining ISO offsets and database timestamp precision. Calendar-date overrides accept inclusive same-day ranges and reject reversed days; Admin converts their end to the next local midnight before sending an instant range. Nullable `notIn` includes NULL rows; other negative text/enum comparisons exclude them unless an explicit null rule includes them. Sorting adds `id` in the selected direction.

Offset count and row callbacks start concurrently. Only an out-of-range nonempty page triggers a second row query; zero total returns page 1 and pageCount 0. Cursor rows fetch one extra record, reverse the order when travelling backwards and check the opposite side concurrently; that check includes an existing anchor. Empty pages have null start/end cursors, while flags describe the data available on each side of the supplied position. No new environment variable is required.

### Validation and errors

At `createListQuery` creation, inspect physical keyword/filter mappings produced by `columns(originalTable)`; filter-only derived expressions declare a matching query family. Selected cursor requests additionally validate sort/id constraints before SQL, without rejecting valid offset-only mappings. These are the physical mappings accepted by the installed Drizzle version; verify its metadata when upgrading:

| Declaration                                    | Accepted column metadata                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Ordinary keyword or text filter                | `PgText`, `PgVarchar`, `PgChar`, including their text enums; no native enum or UUID column                               |
| Localized-text keyword                         | `PgJsonb`; flat string-map output with required English, value-only EXISTS/jsonb_each_text, no field filter/sort         |
| Number filter                                  | `dataType` starts with `number` or `bigint`, or equals `string numeric`                                                  |
| DATE/DATE_TIME display using timestamp filters | `PgTimestamp` or `PgTimestampString` with `withTimezone: true`; no `PgDate` querying                                     |
| Enum filter                                    | Text-family columns above, `PgEnumColumn` or `PgEnumObjectColumn`; values must be a subset of `enumValues` when declared |
| Boolean filter                                 | `dataType === "boolean"`                                                                                                 |
| Related keyword `{ related, on, column }`      | `column` passes the ordinary keyword rule; never a localized-text keyword, filter, sort or id                            |
| Reference filter                               | Physical `dataType === "string uuid"` column; no derived expression                                                      |

Timestamp cursor sorts use the same timezone-aware predicate as date filters. Supported non-null sorts retain their codecs; nullable timezone timestamps opt into { column, sortNulls: "lowest" }. Physical filters keep the column, ordering/boundaries use COALESCE and private cursor projection uses CASE for -infinity or exact UTC microseconds. Only the opted-in codec accepts that sentinel; public/filter dates stay strict. The tie-breaker is a non-null UUID.

| Condition                                                                                                    | Required result                                                                                                    |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Search field outputs Date, boolean, number, only null/undefined or a string/number union                     | Type error in both source and packed consumers, before runtime                                                     |
| Enum declaration has an empty values tuple, or `nullable: false`                                             | Type error; declarations are not untrusted request payloads                                                        |
| REFERENCE declared on a non-string field or with keyword/sort; an untyped one on a non-UUID field            | Type error; `createSearchConfig` also throws naming the field                                                      |
| Unknown filter field/operator, wrong value, extra tree key, excessive depth/rules or empty group             | BAD_REQUEST with the normalized issue path and registered validation rule                                          |
| Invalid keyword, field expression or sort; non-integer page/pageSize                                         | BAD_REQUEST; no silent result-set fallback                                                                         |
| Cursor with page, offset with anchors, or unknown mode                                                       | BAD_REQUEST before database callbacks                                                                              |
| Integer pagination outside bounds or last page                                                               | Corrected values returned in `pagination`                                                                          |
| Both after and before supplied                                                                               | BAD_REQUEST at the later supplied cursor key                                                                       |
| Malformed encoding/JSON, wrong sort, UUID or sort-value type in cursor                                       | BAD_REQUEST with INVALID_VALUE at after or before                                                                  |
| Date outside the shared supported profile                                                                    | BAD_REQUEST at the filter value/range endpoint or after/before; invalid cursor dates execute no database callbacks |
| Search/text mapped to a non-text column, or number/date/enum/boolean filter mapped to an incompatible column | Error naming the declared field at creation in either pagination mode, before database callbacks                   |
| Enum filter values outside the mapped column's `enumValues`                                                  | Error naming the declared field at creation in either pagination mode                                              |
| Date filter mapped to timestamp without timezone, or mismatched derived filter family                        | Error naming the declared field at helper creation; only supported query semantics are accepted                    |
| Nullable cursor sort without lowest-null opt-in, unsupported/timezoneless sort or invalid id mapping                                          | Selected cursor request fails before callbacks; valid offset queries remain available                              |

### Good, base and bad cases

- Good: combine a literal keyword and nested filter, then traverse timestamp duplicates in both directions at pageSize 1 with each record appearing once.
- Base: omitted options use the declared sort and page size; empty offset data returns page 1, zero total/pageCount and false flags.
- Bad: send a cursor from a different sort or a filter with an undeclared key; the operation rejects it with the appropriate public issue path. A UUID or native-enum search field may have a string output type, but its column mapping must fail at creation before PostgreSQL receives `ILIKE`.

### Tests

- For each real list procedure, retain HTTP input/authentication/permission checks and prove identical full-expression/business scope for count, rows, cursor existence and offset retries. Users covers positive/negative/grouped status predicates, deleted precedence and recovery. No shared compiler test substitutes for module authorization.
- Database-backed pagination mechanism tests provide scope only at the pagination entry; count, rows and exists execute the supplied predicate without adding it again. Cover corrected rows, both-direction external anchors, original/relational aliases and explicit undefined scope with keyword/filter conditions intact; type checks preserve required scope and concrete table/item inference.
- Cover every enabled scalar/operator combination against PostgreSQL, including NULL exclusions, literal LIKE characters, SQL-looking text, fractional numeric bounds against integer columns, ISO offset/range boundaries, empty search fields and stable sort ties. Assert the size of each table-driven case set.
- Related keyword fields match literally on core and aliased relational queries, correlating through the alias, and share one predicate across offset count, rows and cursor existence; a non-text related column fails at creation. REFERENCE filters accept only physical UUID columns, compile `in`/`notIn` against PostgreSQL and round-trip flat URL and condition-tree values in Admin. Assert the size of each mapping and operator case set.
- Check physical/derived filter mappings at creation and selected cursor compatibility before callbacks, including text/native enums, enum subsets and Date/string timestamp modes. DATE display retains timestamp queries and MONEY display retains raw numeric queries; PgDate, currency transforms and new exact-money semantics remain unsupported. Assert case-set sizes; metadata-only fixtures need no database tables.
- Assert offset output with `toStrictEqual` for normal, clamped, empty and out-of-range pages, and prove count/rows start concurrently. Assert generated cursors for long ASCII and Unicode sort values are accepted on the next request; walk forwards and backwards through duplicate values, deleted/missing anchors and both endpoints, with exact flags and no private cursor metadata in `items`.
- Include database-generated timestamps and distinct microseconds within one displayed millisecond, plus date-profile/calendar boundaries. Codec tests cover Unicode/scalars/malformed tokens/sort mismatch. Source/packed checks reject incomplete columns, incompatible modes, undeclared inline/predeclared keys and non-string keyword outputs, preserving nullable/optional/enum inference. Verify generated enum choices, DATE/MONEY family mapping, normalized issue paths and precise offset/cursor page types; failing negative assertions require source/emitted diagnosis, not casts or widened types.
- Keep [contracts schema tests](../../packages/contracts/src/common/factories/search-config.factory.test.ts), the [packed consumer](../../scripts/fixtures/package-consumer.test.ts), [database-backed list tests](../../apps/api/src/infra/list-query/list-query.base.test.ts) and [codec tests](../../apps/api/src/infra/list-query/utils/cursor-codec.util.test.ts) green. Router tests over real HTTP cover default/explicit offset plus cursor first/next/previous, filters/deleted scope and mode errors; the bundled Worker covers a filtered offset page and a forward cursor walk through NULL and microsecond ties without exposing private positions. Unused infrastructure smoke does not establish endpoint execution.

### Wrong versus correct

Encoding a timestamp position from `item.createdAt.toISOString()` loses PostgreSQL microseconds and can return the anchor again on the next page. Select the paginator's `cursorValue(table)` expression through the service query, return it as private `{ item, cursorValue }` metadata, and let the paginator encode that exact position; row display formatting remains independent.

Text enums and native enums can both report `dataType: "string enum"`, but PostgreSQL does not provide `ILIKE` for native enums. For keyword/text matching:

```ts
// Wrong: this also admits native enum columns.
const acceptsText = column.dataType === "string enum";
```

```ts
// Correct: match the physical text family, including text-backed enums.
const acceptsText = ["PgText", "PgVarchar", "PgChar"].includes(column.columnType);
```
