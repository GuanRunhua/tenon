# Generated Normal filter contracts

## 1. Scope / Trigger

Apply to TenonTable Normal fields, their shared member policies and the Actor/reference definition boundary. Public behavior lives in [Table UI](../../../docs/admin/table-ui.md#toolbar-and-filter-presentation) and [Forms and server state](../../../docs/admin/application.md#forms-and-server-state).

## 2. Signatures

- `createReferenceSource({ getQueryOptions, transform, knownOptions?, nullOption? })` returns one heterogeneous Table source. `withDefinition(consumer)` keeps native query-function data, error, observer data and tagged key correlated through a generic consumer; its stable module-level renderer observes the definition.
- Shared member opt-ins are `labelGroup` / `labelWidthMax`, date-only range `allowOpenRange`, Select page `isTruncated`, and Number `preserveDraftOnBlur`. Defaults retain whole-form labels/cap 240px, closed ranges, complete-list end feedback and native numeric blur normalization.
- Normal's private per-kind native model binds text, nullable numbers/booleans, string arrays and string date ranges. The Table owns committed Router/Query state; the form owns the ordinary draft.

## 3. Contracts

- Encode raw field names before binding native paths; dotted/bracket keys must round-trip as original business keys. Initialize/project all configured fields, render only visible definitions, retain only genuinely unbound criteria, and preserve 0/false. Never maintain a second ordinary draft mirror or one form per field.
- CSS owns responsive tracks. Read the computed grid for label-group assignment, using stable keyed members and root-scaled 10rem caps. Reflow/hide/reorder/locale changes must not remount controls, lose focus or reset values. Actual date-range minimums trigger the existing row stacker before either full endpoint clips.
- Normal alone owns a keep-mounted TenonForm; Builder is a sibling plain form. External footer submit uses native `form=` association. Hidden Normal validation/presentation cannot change Builder controls or block its Apply path.
- Normal unsaved-value detection uses native `!state.isDefaultValue`; `state.isDirty` is sticky after a user edit and stays true when the value is manually restored. Compose current/default equivalence with the independent unfinished-text `hasDraft` guard. Restoring the initial values clears Discard and re-enables quick filters without Search, Discard or reopening; unfinished numeric/date text still blocks.
- Search and Normal→builder read the current native store and draft probes. Field Clear edits only its value; footer Clear keeps source ownership. Discard/equal-value reset/external replacement/reopen retire the correct view drafts. Normal enables `preserveDraftOnBlur` so focus movement cannot silently remove an unfinished number and broaden the query. It composes installed `useNumericFormat` / `NumberFormatBase`; parsing, formatting and caret remain dependency-owned, and slot/native blur still runs once.
- Query definitions retain canonical raw cache/key/queryFn/error/signal/auth-retirement ownership. A uniform unknown Query signature loses callback/key correlations; do not solve that with casts, callback rewrites, repeated parsing or projected options under a raw-page key. The constructor's metadata-only index supports selected-ID remembrance, never menu choices/raw pages/query state. Table retains remembered→known→short-ID naming.
- Permission/anonymous definitions are separate source instances. An unauthorized observer must neither fetch nor reuse privileged directory choices, including late completions. Deleted stays selectable, anonymous stays distinct from All, and Actor remains first-page 20/all statuses.
- A null continuation with `isTruncated` means refine search; a real continuation takes precedence. Disabled/no-current-data definitions use native `isLoading`, not `isPending`, for active loading feedback. Normal uses native inline search; direct quick/builder retain their existing independent popup search.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Partial date/number after focus moves | Keep visible draft; block Search and transfer without submitting old model |
| Valid date-only single bound | Normal accepts; default business range still rejects incomplete pair |
| Reversed/malformed/bounds-invalid range | Native error; no stale query commit |
| Empty Normal Clear while Builder is applied | Retain source-specific committed Builder scope |
| Anonymous/no-directory source after privileged read | Only anonymous choices; no directory fetch or cached/late result leak |
| Invalid projected model | Localized native summary using existing list copy, never internal `incomplete` literal |

## 5. Good / Base / Bad Cases

Good: a hidden raw `count[0]` criterion retains 0 while another visible field edits. Base: enum Clear publishes an empty draft selection, then explicit Search removes its query criterion. Bad: a blur clears `-`, and switching tabs transfers the previous number as if no unfinished edit existed.

## 6. Tests Required

Keep actual member/owner regressions for raw names, hidden/reordered fields,0/false, real CSS-track groups/root cap/focus identity, source-specific Clear, drafts/reset/reopen/transfer and native external-footer submission. The mounted Table regression must edit a Normal value, manually restore it, then successfully apply a quick filter while proving draft edit/revert did not navigate or query. Keep default Number blur tests unchanged and opt-in sign/decimal/slot-once/reset tests. Route-owned source tests cover raw canonical cache/dedup, different mounted searches, Retry, Deleted metadata, cached/late permission isolation and remembered labels. Kit tests never import routes. Static previews are design evidence; final real Users/Roles/Audit runtime and bounded rendered audit remain separate acceptance.

## 7. Wrong vs Correct

Wrong: nest ConditionBuilder under the TenonForm root and override descendant CSS, or suppress native draft checks at the Table caller. Correct: sibling source forms, current native guards and the real shared member policy. Wrong: label-group math duplicates CSS breakpoints. Correct: derive groups from rendered tracks. Wrong: replace canonical source typing with `unknown` or a cast. Correct: preserve its complete generic definition at construction and consume it through one stable native observer boundary.
