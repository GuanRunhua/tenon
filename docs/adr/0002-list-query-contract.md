---
status: accepted
implementation: contracts, API infrastructure and Admin offset lists implemented; cursor Admin awaits its first consumer
date: 2026-10-04
---

# List queries send a validated query-builder tree to a Tenon-owned compiler

Admin lists combine keyword search, quick filters, an advanced filter and single-column sorting, with offset or cursor pagination. Each list declares its keyword-search fields, quick filters, advanced-filter fields, sortable fields, default sort and pagination mode once in contracts. The API input schema and the Admin URL schema are both derived from that declaration. Only fields the list returns can be searched, filtered or sorted, so filtering cannot reveal hidden values. The advanced filter is sent as a strict subset of react-querybuilder's rule-group JSON: combinator, rules, field, operator and value, with no ids, value sources or NOT. It allows one nested group level and at most ten rules. The API compiles a validated tree into Drizzle conditions with its own compiler, escapes LIKE input and matches text case-insensitively.

We do not use react-querybuilder's `formatQuery` Drizzle export on the server, because it failed on Drizzle 1.0 rc.4:

- Passed as a relational `where`, its function was silently ignored and every row came back.
- It has no field whitelist, so prototype keys reached SQL.
- Its `like` is case-sensitive and does not escape user input.

A neutral filter language, such as Payload's `where` or Drizzle's object filters, would add a translation layer and express nothing more. A flat condition list, as in tablecn, cannot express groups. The cost is that the API contract follows a UI library's data shape. Replacing react-querybuilder needs a client-side converter, and after the first production release a change to this shape follows the API compatibility rules.

Admin URLs are lenient. If the advanced filter in a URL fails validation, Admin drops the whole tree, because dropping single rules would silently widen an AND or narrow an OR. Other invalid values fall back to their defaults. The API is strict for every input that decides the result set: filter, keyword, quick filters, sort and cursor. These either take effect unchanged or fail validation, and the API never echoes them back. It corrects only the page and page size, clamping them into range, and returns the values it used in `pagination`; Admin writes them back to the URL. Undeclared top-level keys are stripped.

Responses are `{ items, pagination }`. Offset pagination returns the total from a separate count query. Cursor pagination uses Relay names (`startCursor`, `endCursor`, `hasNextPage`, `hasPreviousPage`) and the URL parameters `after` and `before`.

The API list helper receives the original table and an alias-aware column mapper, so it can check cursor column constraints at declaration time. It supplies SQL and pagination callbacks while services retain database access and business scope. Cursor queries select an exact private sort value separately from the public row: PostgreSQL timestamps can contain microseconds that JavaScript `Date` drops, and using a rounded row value as the cursor position can repeat the anchor. This metadata does not enter `items`.

Cursor tokens have no fixed length cap: a permitted text sort value can encode beyond an arbitrary short limit, and every emitted cursor must remain usable on the next request. Decoding still validates its canonical encoding, JSON shape, sort and value types. Date filters and cursors share the [contracts date profile](../../packages/contracts/AGENTS.md#list-declarations), rejecting ISO representations that PostgreSQL cannot accept before they become query failures.

The Admin offset infrastructure now uses the same list definition for URL validation and RQB fields, with a Base UI adaptation of the upstream shadcn controls and TanStack Table v9 for manual sorting/pagination. The first consumer is the read-only `/users` page; navigation and management actions belong to user management. Calendar ranges include both days, including a same-day range, and convert to a browser-local half-open instant interval before the API request. URL history, raw-search normalization and private-cache lifecycle are owned by the [Admin guide](../../apps/admin/AGENTS.md#lists). Cursor controls remain deferred until a real cursor list exists.
