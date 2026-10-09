# Lists

## 1. Scope and trigger

- Signed-in lists compose [useTableSearch(config, options?)](../../apps/admin/src/routes/_app/-hooks/use-table-search.ts), the module's checked useGetXxx(table.input) and [TenonTable](../../apps/admin/src/routes/_app/-components/tenon-table/tenon-table.tsx). Users defaults to offset; a fixed caller may choose cursor through the controller option. Requests/cache functions remain in lib/apis/<owner>/; route columns/cells remain in that route's -components/. Config contains no pagination selection, and the table adds no second mode prop or end-user switch.

## 2. Signatures

For toolbar, filter-panel presentation, column settings, sizing, values and view tools, read [Table UI](table-ui.md).

- Derive route validateSearch with [createListSearchSchema](../../apps/admin/src/routes/_app/-utils/list-search.util.ts) from the concrete shared config and fixed caller mode. useTableSearch owns normalized search/input, partial setSearch, complete replaceSearch, clearFilters and conditional offset correction. Omitted options use offset; { pagination: "cursor" } selects cursor, and { syncToUrl: false } retains independent mounted state without URL writes. Keep inferred concrete config/caller types rather than widening to the structural SearchConfig boundary.
- Import the card, createTableColumns, props/metadata types and TENON_TABLE_FEATURES from tenon-table.tsx. Private components keep their existing components/<name>/<name>.tsx layout and colocated tests; shared hooks/types/constants/utils/factories remain at the table owner. Generate native data columns from item-keyed page options; use native helper composition for actions/group/function-accessor columns. Page options supply headers, enum presentation, widths, formats and typed cell/currency callbacks without repeating field kinds. Keep native row/cell identity, permissions, settings and query result handling. Existing toolbar/empty/tools/height/actions options retain their behavior; no pagination or test-only draft props are added.
- Derive keyword eligibility, field editors/operators, enum legal values and sort authority from createSearchConfig. ColumnMeta.search is false or { quickFilter?, advancedFilter? }; omitted flags inherit enabled field search, and advancedFilter governs the one Normal/RQB panel. Metadata cannot grant capability or erase retained criteria. String headers/meta.label and existing filterLabels supply presentation; enum maps label schema-owned choices and never become legal-value authority. Native custom columns retain valueType metadata and full-row/cell/nullable-enum type constraints; generated columns materialize it from shared fields.
- Place quick entries beside applicable visible leaf header labels as accessible filter-icon menus, with sort/filter buttons as siblings. Enum toggles support multiple schema-owned choices and commit immediately; clear removes that field only. Date ranges reuse the common range editor and require confirmation; other scalar controls preserve zero/false/empty/literal-all values. Queryable fields omitted from table columns remain in the panel, with no unmatched/group toolbar quick control. Global flags and meta.search hide entries without clearing applied values. Headers remain usable during pending/new-address failures without fabricated response data.
- The controller/card reuse toListInput, Tenon tree/calendar validation and existing navigation/correction helpers; RQB adaptation stays at its editor edge. Unsupported ordinary URL values follow field-owned normalization, while invalid filter never becomes a dropped-tree/broader fallback or revives ignored flat values. The owning [Users API](../../apps/admin/src/lib/apis/user/get-user-list.api.ts) keeps generated keys, checked per-mode page schemas, Query context/signal, freshness and auth retirement. Rebuild native options from its generated key/original query function instead of spreading SDK union-correlated callbacks.

## 3. URL, request and cache contracts

- Reparse matched search before render/control/input use because Router merges inherited raw search into validated child output. Normalize incoming raw state, preserving child path/hash/history and foreign values. Own q/filter/sort/pageSize, both navigation families and generated flat field/date keys; current caller mode selects valid positions. A present filter silently removes flat field criteria and keeps independent parameters. Valid Normal/quick write flat values; RQB always writes filter JSON. Scalar enum is a field parameter, multi-enum uses per-field Router array encoding and ranges use field.from/field.to. Both correction paths use replace and omit implicit defaults; explicit sort overrides survive until the third click removes sort.
- [toListInput](../../apps/admin/src/routes/_app/-utils/list-input.util.ts) retains local calendar conversion: <D uses <D0, <=D uses <(D+1)0, >D uses >=(D+1)0, >=D uses >=D0 and inclusive between uses [D1 0,(D2+1)0). Advance the local calendar rather than adding24h; preserve years below100 and seed TZ in tests rather than a production argument. Shared validation keeps ISO years/offsets/fractional precision and operator-dependent boundary legality. Incomplete native controls never submit/convert; invalid filter conversion remains an error rather than broader results.
- Keep keyword drafts private until the 300 ms pause. In URL mode they belong to the full ambient Router URL and originating matched keyword; in memory mode they belong to committed local state, so unrelated navigation leaves them intact. Retire the stored draft when either changes, including when the match catches up with a raw navigation; hiding it alone lets Back/Forward to its original URL revive it. Reset page on keyword, quick-filter, advanced-filter, sort or size changes. The [frontend history rule](../coding-standards/frontend.md#state-ownership) owns which actions push or replace.
- The owning list API parses/normalizes input before generated key creation, so default/explicit offset share keys and cursor-first/after/before remain distinct. Check the selected page schema before exposing mode-specific Query types. Preserve original queryFn/full context/signal, keepPreviousData, freshness and invalidation. The existing shared paginated hook seeds an effective offset key before return only while the full request and abort/auth ownership remain valid; cursor never fabricates a corrected page/key. Cursor query/sort/size edits reset anchors, directional navigation removes the opposite anchor, and empty anchored pages offer first-page recovery without totals/page/last controls.
- Module-owned scalar API scopes survive every accepted input schema and normalization before SDK key creation; effective offset keys retain the same scope. `userSearchConfig` accepts an independent UUID `roles` member scope in union/offset/cursor inputs, keeping distinct roles and the all-users view in distinct caches. Its row-summary array is not a searchable field and generates no form/header filter; the current Users page does not set this scope.
- While a new address loads, native `keepPreviousData` may show previous rows with loading feedback. A terminal new-address failure shows structured error/reference/Retry without previous-address rows; controls and URL retain the new request. A failed refresh retains that address's own Query data and refresh-error message. Keep native Query results without a last-address fallback.
- Authentication cache removal retires the user-list family through its owning API function alongside `account.me`, leaving unrelated public caches available. Add each future private cache family to that lifecycle before showing its data across authentication transitions.
- This adapter adds no environment keys; browser checks use the checkout's existing `ADMIN_PORT` and `API_PROXY_TARGET`.

## 4. Validation and error matrix

| Condition | Result |
| --- | --- |
| Invalid list-owned ordinary URL value | Drop that value and replace only the owned slice; retain foreign values. |
| Invalid filter JSON/tree or converted filter date outside API profile | Retain validation failure; execute no broader fallback and revive no ignored flat criteria. |
| Incomplete or over-limit draft | Retain editing state and show validation; valid empty Normal search may replace filter. |
| RQB to Normal switch | Start empty ordinary draft; preserve applied filter/results until valid Normal Search. |
| Pending new address with placeholder rows | Show previous rows/loading; do not correct pagination. |
| Failed, fetching, unfetched-after-mount or obsolete-input response | Leave current state unchanged; use native read-error states. |
| Fresh successful effective page/size differs | Replace owned pagination and reuse the effective-key response. |
| New-address read failure | Show structured error/reference and Retry without previous-address rows. |
| Same-address refresh failure | Retain its own successful Query data and refresh-error/Retry presentation. |

## 5. Base, good and bad cases

- Base: `/users` uses declared defaults; the all-users view excludes deleted users.
- Good: `page=99` returns the effective final page and replaces owned pagination without a second read or losing foreign URL values. Deleting the last row on the last page uses the same effective-key reuse for the subsequent read.
- Bad: Sydney `>= 0001-01-01` exceeds the instant profile, while `> 0001-01-01` remains legal. Los Angeles `<= 9999-12-31` exceeds its next-day bound, while `>=` on that day remains legal. Validate the selected operation rather than banning the boundary date.

## 6. Required tests

Column settings, sizing and presentation checks live in [Table UI](table-ui.md#required-tests).

- Preserve the [URL/date/navigation/field tests](../../apps/admin/src/routes/_app/-utils), pagination/empty tests and [Query cache regressions](../../apps/admin/src/lib/apis/user/get-user-list.api.test.ts). Assert ordinary field correction versus invalid-filter failure/no fallback, all five ambient-TZ date operations (DST/month-end/profile bounds), id-free wire expressions, declared choices, sort resets and fresh/current response ownership. Source/packed tests retain authoritative config/column and mode-specific client inference.
- Use [mounted controller/card regressions](../../apps/admin/src/routes/_app/-components/tenon-table/tenon-table.test.tsx) and actual Router/Query observers for foreign/child/hash/history preservation, URL/memory ownership, fixed offset/cursor modes, placeholders/read failures, offset effective-key reuse, cursor directional/first-empty recovery, invalidation, abort and auth retirement. Offset corrections reuse one completed read; StrictMode may abort its initial rehearsal. Pending private reads seed nothing after removal in either mode. Shared schema changes preserve real packed consumers.
- Filter-mode regressions cover source-specific flat/JSON submission, current form-draft forward conversion, invalid/partial transfer blocking, valid empty Normal replacement, quick dirty protection and close/reopen source. Include immediate multi-enum, confirmed ranges, zero/false/empty-enum, one-sided/same-day bounds, applied counts, clear/reset ownership, translations/focus and keyboard tabs. Ego checks real requests/URLs and mobile/fullscreen without the obsolete complexity-conversion notice.
- Ego checks controls/debounce, push/replace and exact-URL Back/Forward retirement, ordinary/RQB transitions/limits, priority cleanup, real date requests, both fixed caller pagination modes/recovery, validation/failure handling and both languages/themes. Record injected failures separately from real filtered zero-result and real API/Worker evidence.

## 7. Wrong and correct

Wrong: compare a new raw URL with an old rendered match, hide a stored draft without retiring it, or correct pagination from placeholder rows. These can overwrite a legitimate navigation.

Correct: normalize the incoming raw URL itself, reparse matches for rendering, retire drafts on ownership changes and correct pagination only from fresh responses still matching the current raw search.
