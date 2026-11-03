# Cooperative page protection

## 1. Scope / Trigger

Protected workflows share the session bridge above the keyed PageOutlet. Use it for navigation, native unload, PageTabs Refresh and owner-selected local replacements; ordinary/guest Forms remain independent.

## 2. Signatures

- `usePageGuardOwner(owner)` registers `{ name, read, discard, affects? }`; `read()` returns `{ session, revision, interactionRevision, isDirty, isPending }` from the native owner.
- `usePageGuardPolicy((target, signal) => Promise<boolean>)` registers nonmutating asynchronous decisions. Targets are navigation `{ current, next }`, refresh or local; locations use Router parsing, including raw search semantics.
- `usePageGuardIsSealed()` subscribes to the shared seal. `scope.runLocal(owner, transition)` confirms/revalidates one owner (or, with `undefined`, every owner a local transition affects), commits and releases its own token, including after a failed commit. PageTabs uses `PageRefreshGuard.confirm/isCurrent/accept/release` before existing refresh preparation and actual remount/refetch.
- Internal `scope.isConfirming()` reads only the current approval's confirmation lifetime, set synchronously around the awaited decision and cleared in `finally`. PageTabs menu focus return uses this optional ambient reader before a newly requested modal exists in the DOM; it is distinct from the accepted operation seal.

## 3. Contracts

Store only opaque identities/readers/revisions and flags in the coordinator. Native Forms keep values/errors/drafts. Confirm once, await all participating policies, revalidate unchanged idle sessions, then seal synchronously before accepting a transition. Registration changes abort preparation; accepted tokens survive owner/policy cleanup and remount. Exact-token completion alone releases the seal. Every intended Save/Enter/replacement entry rechecks live eligibility and seal, including queued callbacks. Each owner gates dirty and pending protection on cached-account presence when session-end priority applies.

Kit owners read account presence through `lib/apis/account/utils/cached-account.util.ts`, whose actual SDK-derived key is shared with the existing `me.api.ts` re-export. Avoid importing authentication/cache-removal factories merely to read presence. Keep exported SDK helpers named through supported public types (`orpcQuery: RouterUtils<typeof orpcClient>`), and verify the real strict declaration consumer after changing this boundary; source-only typecheck cannot detect nonportable inferred private SDK names.

Queued table intents capture the stable controller binding, edit generation and native owner identity. Disposal, replacement or explicit cancellation cannot turn an old guarded operation into an ordinary unguarded update. Preserve functional composition after a successful accepted transition within that same binding. Registration cleanup clears its saved registration identity so actual StrictMode setup/cleanup/setup re-registers. Keyword source/value retirement and unmount invalidate held intents; ordinary metadata callbacks and disclosure do not restart their lifetime or debounce deadline.

An accepted `runLocal` callback applies its owner's primitive transition under the seal. Do not nest an already guarded table-controller method inside it: that method correctly refuses a new deliberate entry under an accepted seal. Call the original controller directly and let its private boundary select its row owner. Keep generic coordinator callback/reset tests separate from actual public two-table query-isolation tests.

A refused native Router navigation can leave its commit Promise pending. Settle the private queue from the exact bridge refusal; accepted navigation still waits for native completion. Router follows a loader/beforeLoad redirect with `ignoreBlocker` and emits `onResolved` only for the redirected location, never the accepted href, so the bridge releases an accepted navigation on the next resolution rather than an href match; the seal already refuses every other guarded navigation meanwhile. Automatic normalization/effective-page effects observe the native seal and recompute current route/raw input/fresh response after release. Never buffer or replay a refused deliberate action, an obsolete judged response or a retired controller.

Quick-filter acceptance owns its open popup until acknowledgment. Native focus-out caused by the shared modal must not discard that local draft; a declined row transition retains it, while validation failure keeps its separate error meaning. Test actual native members and a real awaited business confirmation portal, including a successful ordinary Enter; a title claiming popup/portal coverage without mounting one is insufficient.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Any selected owner pending; confirmation/policy declines | Refuse with original draft, URL and epoch intact. |
| Session/revision/interaction or registration changes before acceptance | Retire the decision; stale completion cannot discard or release a newer seal. |
| Policy throws | Refuse and use existing normalized error feedback. |
| Accepted navigation loader or refresh/refetch remains pending | Keep the shared interaction seal through actual completion, even after owner cleanup. |
| Protected workflow lacks provider | Clear integration error; no independent fallback blocker. |

## 5. Good / Base / Bad Cases

Base: clean idle owners proceed without a discard prompt. Good: Profile and a second dirty owner aggregate once; a local replacement selects only its table owner. Bad: a policy resets a draft while preparing, or disabled buttons substitute for a semantic seal. Translation-only rerenders retain owner identity, while changes to destination eligibility (Profile compact mode) re-register and invalidate preparation; otherwise an initially excluded owner can become affected unnoticed.

## 6. Tests Required

Use the actual Router/PageTabs/provider and cached-account fixture. Cover decline/accept, multiple owners/policies, late rejection, selected local ownership, superseded decisions, owner/policy cleanup after acceptance, held loaders/refetch and stale token release. Preserve actual Profile pane/compact/locale/cache/uncertainty regressions and Activity refresh preparation. Use browser history for installed POP blocking; its queued replace/push fixture must flush each intended physical entry separately. Assert unchanged draft/URL/title/epoch on refusal and semantic Save/Enter refusal throughout the seal. [Product regressions](../../../apps/admin/src/components/layout/page-guard-provider/page-guard-provider.test.tsx).

An ordinary Form used in a Demo is still a real shared guard owner. Exercise both dirty and genuinely held pending submissions while removing the actual cached account; protection retires without pretending the dispatched request was cancelled. The [ordinary Demo owner regressions](../../../apps/admin/src/routes/_app/demo/-components/editable-table-demo/components/table-demo-profile/table-demo-profile.test.tsx) seed the existing Query cache and native fixture rather than adding a testing prop.

Record focus at actual native outside-content `aria-hidden` writes; eventual modal focus alone hides a timing defect. A real ContextMenu → shared confirmation regression waits for native menu close and records transient focus back to its opener while the prompt is open. Active-element or live-modal DOM checks alone are insufficient because Base UI resolves final-focus targets before mounting the new modal, then focuses later. Keep editing receives focus on popup mount; the old menu yields through synchronous confirmation metadata. Respect native NumberInput blur before editing under a held policy: open/accept confirmation with clean numeric text, wait for the real policy with the modal closed, then edit raw drafts. Assert unchanged canonical object/model revision/dirty flag with only interaction revision advancing; never refocus behind an open modal and expect pre-blur text/value.

## 7. Wrong vs Correct

Wrong: `useMemo(() => owner, [t])` re-registers on locale refresh, invalidating valid refresh approval; keeping every predicate input in an unchecked ref can miss an owner becoming affected. Correct: stable owner memoization excludes translation identity but includes actual predicate eligibility, and a layout-committed reader supplies its localized label. Wrong: release the seal from arbitrary cleanup. Correct: accepted navigation/refresh retains its token until the matching Router resolution or actual refresh `finally`.
