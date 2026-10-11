---
status: accepted
implementation: shared contracts, API list infrastructure and Admin list controllers
date: 2026-10-04
updated: 2026-10-11
---

# Lists declare fields once and use flat URLs or a Tenon condition tree

Each list uses createSearchConfig to declare its public item schema and each field's valueType, keyword, search and sort capabilities once. The item owns keys/output types and enum choices; defaultSort selects an enabled sort key. Only returned fields can be queried, so conditions cannot expose hidden values. Admin derives URL validation, ordinary controls, RQB metadata and typed native data columns; page-owned options supply presentation. Quick and Normal share ordinary field values, while RQB identities stay at its editor edge. The config contains no selected pagination mode.

The [localized-text extension](0003-localized-business-text.md) adds the explicit keyword mode `"localizedText"` for flat string maps with required English. It keeps TEXT presentation and physical alias-aware JSONB mappings; EXISTS/jsonb_each_text tests only values with the existing escaped pattern. Ordinary keyword:true remains text-only. The map mode enables neither field filtering nor sorting and changes no pagination/query-locale ownership.

A keyword field may also live in a related table. Its API mapping `{ related, on, column }` compiles to an EXISTS subquery correlated through `on` to the callback's possibly aliased table, with the same escaped pattern. The result stays one predicate for rows, count and cursor existence, and a to-many relation never multiplies rows. Relation fields serve keyword search only: EXISTS yields no column to sort by, and negated or null relation filters need to-many semantics defined first, so both wait for a consumer. The operation log's actor name and email are the first relation keyword fields.

REFERENCE fields pick related rows by ID: a UUID item field filtered only by `in` / `notIn` over at most 100 distinct values, never keyword or sort. Admin's Normal editor means "is any of" and writes repeated flat `<field>=<uuid>` values, like enum membership; the condition builder offers both operators with the same picker. Options come from a page-owned source, so the list contract gains no lookup procedure. The implemented to-one form maps to a physical UUID foreign key and compiles to `IN` / `NOT IN`. A to-many reference, built when a page first needs one (such as a Users role filter), compiles `in` to `EXISTS (link where id in …)` and `notIn` to `NOT EXISTS (…)`, so a row with no links matches "is none of".

Ordinary form/quick submissions use readable field parameters: status=active, name=Alice and createdAt.from=2026-10-01&createdAt.to=2026-10-09. Multiple enum values use the Router's per-field array encoding. Flat conditions combine with AND. RQB always writes filter JSON, even for a simple AND; no automatic downgrade or reverse projection is needed.

A present filter takes precedence over flat field conditions, which are silently ignored/removed. Independent q, sort, pageSize, valid caller navigation, child/hash/history and foreign state retain their owners. This intentionally changes old mixed status-plus-filter links. Invalid filter values remain a validation failure: they must never revive discarded flat fields or execute an unintended broader fallback. Other ordinary URL correction remains the [Admin list contract](../../apps/admin/AGENTS.md#lists)'s responsibility.

Applied filter opens RQB. Selecting Normal starts an empty draft and preserves applied results/URL; valid Normal search, including an empty form, replaces filter and restores quick editing without another confirmation. Entering RQB converts the current valid form draft to AND rules; invalid/incomplete controls block transfer. Switching/editing alone never submits. Reopening seeds committed source, and dirty panel drafts block quick commits until submitted/discarded.

Both sources submit the same validated Tenon expression to the API. Its retained wire grammar is a strict subset of react-querybuilder rule-group JSON: combinator, rules, field, operator and value, without ids, value sources or NOT; at most one nested group level and ten scalar rules. The API compiles it with its own Drizzle compiler, escapes LIKE input and matches text case-insensitively. A different UI builder requires an edge converter; changing the wire grammar after first release follows the [compatibility policy](../coding-standards/api-design.md#compatibility). No RQB runtime or formatQuery runs on the server.

The original formatQuery Drizzle export failed on Drizzle 1.0 rc.4:

- Its relational where function was silently ignored and every row returned.
- It had no field whitelist, so prototype keys reached SQL.
- Its like matching was case-sensitive and did not escape input.

The API strictly validates every result-set parameter and strips undeclared outer keys. It corrects only integer pagination bounds and returns effective metadata; Admin owns URL correction. Services execute queries, own derived fields/business scope, and apply the identical scope to count, rows, retries and cursor existence. Users defaults to excluding deleted accounts; a positive status equality/membership selecting deleted expands scope before the full expression is evaluated. Status precedence remains deleted > disabled > password-setup-required > active.

The same procedure supports caller-selected pagination: omission/default offset uses page; explicit pagination: cursor distinguishes the anchorless first request and uses after/before. Reject mode-incompatible keys, both anchors and unknown modes. Responses stay { items, pagination }: offset exposes effective page/size/count/flags, cursor exposes startCursor/endCursor and directional flags without fabricated totals/pages. The owning Admin API hook checks the selected page schema before exposing mode-specific Query results; generated keys and original Query context/signal retain cache/cancellation ownership.

The list helper receives the original table and an alias-aware field mapper. Physical keyword/filter mappings are checked at creation; module-owned derived filter expressions declare their validated query family. Cursor sort/id compatibility is checked for the selected cursor request before SQL, preserving valid offset-only mappings. Exact private cursorValue is selected separately from the public row: PostgreSQL timestamp microseconds survive even when JavaScript Date display rounds them. Tokens have no arbitrary length cap; canonical encoding, sort, scalar/date values and UUID are still checked. Position tokens retain existing concurrency limits rather than promising snapshots.

DATE/DATE_TIME display semantics reuse the existing timezone-aware timestamp query family; MONEY display semantics reuse existing numeric queries in raw value units. No SQL-date, currency transformation or exact-money query family is introduced. Calendar ranges include both days and allow same-day/one-sided bounds, converting by local calendar day to half-open API instants rather than adding 24 hours. The [shared supported date profile](../../packages/contracts/AGENTS.md#list-declarations) preserves valid offsets/fractional precision and rejects unsupported representations before PostgreSQL.

Users remains the default-offset consumer and Roles selects offset. The operation log is Admin's first fixed cursor caller: its log grows without bound, so `auditLog.list` accepts cursor requests only. Admin supports fixed cursor callers with previous/next/first-page recovery and size controls, without a runtime mode switch or second table prop. Native TanStack columns/settings/actions, Base UI controls, URL/memory independence and private-cache retirement remain owned by the [Admin guide](../../apps/admin/AGENTS.md#lists).
