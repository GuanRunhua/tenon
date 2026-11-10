# Managed server feedback contracts

## 1. Scope / Trigger

Apply when changing `useTenonForm`, the per-form feedback runtime (`utils/server-feedback.util.ts`), FormScope managed submit/reset or its `hasAnyDraft` query, Steps failure routing, `useTenonFormFeedback` adapters, or the overlay hooks built on them. [Forms and server state](../../../docs/admin/application.md#forms-and-server-state) owns the public behavior (D-497–D-500, D-512).

## 2. Signatures

- `useTenonForm(options)`: the input is native options plus `errorFields` and `onSubmitMeta`; the result is the same native `ReactFormExtendedApi<…, TenonManagedSubmitMeta<Data>>` object with the `TenonFormMembers` attached under short names, such as `form.Input`. An `errorFields` value is a field name or a resolver `(error: TenonRemoteException) => name | undefined`. The managed `onSubmit` receives `idempotencyKey: string` and `meta: { data, reportFailure }`, and `data` is exactly `undefined` when absent. `createManagedFormOptions` is kit-internal.
- `getServerFeedback(form)`, keyed by `form.store`:
  - `manage(port)` runs from the hook's layout effect.
  - `begin()` returns `{ submission, isCurrent(), hasCapturedFailure() }`, or `undefined` for an unmanaged form.
  - `isManaged()`, `retire()`, `get()` and `subscribe()`.
- FormScope `submit()` returns `{ token, result }`; [form submission](form-submission.md) owns its results and token. On `failed` a direct caller calls `focusErrors()` itself; the Form's own submit event already does.
- FormScope `hasAnyDraft()` asks every registered draft probe without reporting or requesting focus, so a close decision can call it; `checkDrafts` stays the submit-time reporter.
- The managed `onSubmit` wrapper is the one business wrapper: it enters the attempt, runs business code, reports a thrown failure once and records the live attempt's business outcome for [form submission](form-submission.md). Its existing catch classifies `isUnconfirmedWrite` once for action-key retention before reporting; business callbacks rethrow RPC failures and do not report action-key outcomes. Native workflow guards may still classify failures for their own recovery. Swallowing the failure is a normal return and retires the key.
- Internal `useTenonFormDraft(field, probe)` returns a source-owned notification callback; `useTenonFormDraftRevision(form.store)` subscribes to the Form's numeric revision, for workflows that reread drafts in effects; a render that needs the answer uses `useTenonFormHasDraft(form.store)`, which subscribes to the revision and asks the probes at render, uncompiled, so React Compiler never caches `hasAnyDraft()`. Native store/name/token determines registration lifetime; live probe callbacks update separately.
- `TenonFormPresentedFailureContext` names the form-level failures the surrounding workflow presents itself, such as the overlay's unconfirmed-write warning; the Form's summary omits them, and FormScope resets it for a nested Form.
- `useTenonFormFeedback(form)` returns `{ submit, reset(values?), getFieldErrors(field), formErrors }`, for native forms rendered without TenonForm.

## 3. Contracts

- Never read `form.options`. Native `useForm` returns a one-time spread copy (`@tanstack/react-form` 1.33.5 `useForm.tsx:228-247`), so its `options` stay at the first render, while the real FormApi gets `update(opts)` every commit. The latest `onSubmitMeta` and `errorFields` reach `begin()` only through the port.
- Every `begin()` builds a fresh `{ data, reportFailure }`. The wrapped `onSubmit` identifies its attempt by that `reportFailure`. An attempt retired by a newer attempt, a reset or owner unmount fails `enter()` and never reaches business code; its late failure is dropped.
- `publishFailure` resolves a code's binding once, when the failure is published: a resolver reads the failure's data, such as a name collision's locale, and its result passes the same registered-field check as a plain name. The issue then behaves like any bound one: its row turns invalid and a relevant edit retires it. A resolver that returns `undefined` or an unregistered name leaves the failure at form level. A resolver validates the data it reads, since `error.data` is unknown.
- Server issues never enter native `errorMap`/`onServer`; member draft messages stay in `errorMap.onSubmit`, where [field validity](field-validity.md) writes and retires them. A wrapper that reacts to a failure, such as opening the collapsed panel that holds its field, does so by error code in its `onSubmit` catch before rethrowing, not by selecting native `fieldMeta`.
  - A relevant field edit permanently retires that field's issue, and a revert does not restore it.
  - Relevant means the value at the issue's path changed. Each values snapshot is diffed structurally into terminal changed paths, independent of which fields were registered then. A change at the path, inside it or at an ancestor counts; a sibling or another array item does not, and a resized array or a missing key counts at that path. The same test drops the live request's issues and retires displayed ones.
  - Form-level issues survive unrelated edits until the next managed attempt or a real reset.
  - The last owner's unmount clears the feedback, so a container keeps its Form mounted while hidden.
- ACK stays business-owned. When work after ACK can fail, retire the attempt at the ACK point with `reset(values)` (PasswordSetup passes `form.state.values` so the inputs are not cleared). Steps' receipt retires it automatically.
- Raw `form.handleSubmit()` stays native: the default `reportFailure` rethrows and is never registered as an attempt.
- A workflow acts on its own `submit().result`: only `completed` permits exit; `kept-open`, `failed`, `retired` and `blocked` do not, and a rejection is shown as a failure. Never add a fake overlay registration or a second business completion engine.
- NumberInput, TagInput, TimePicker and shared DatePicker/ranges notify actual local/popup edits and retirement after updating their own refs or field validity, including true-to-true draft edits. Workflow subscribers reread native equality/probes; no copied values/errors/text or public revision prop. Metadata changes must not re-register and loop. Old same-name registration cleanup/notifications cannot retire a replacement or affect another Form.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| BAD_REQUEST issue with an exact registered string path | Field issue; otherwise form level (root, numeric, unknown, unregistered) |
| Captured `undefined`/non-error value | Generic form message (summary and `formErrors`) |
| Cancelled communication exception | Captured, silent by design |
| Failure after ACK/retirement, managed form | Dropped; `submit()` resolves |
| Same failure, plain form | Native rejection; Form focuses the reachable error |
| Final Steps failure | Owning step activates, then one focus; root errors stay in the summary; Next and retry never blocked |

## 5. Good / Base / Bad Cases

- Good: Steps `onSubmit` passed to `useTenonForm` reads `reference.current?.prepareSuccess()` and lints clean, the same as with `useForm`.
- Base: Profile uses `useTenonFormFeedback`, passes `submission.idempotencyKey` to its write and retires feedback at ACK; an unconfirmed result remains manually retryable.
- Bad: a render-time options helper that freezes metadata, or closures passed to a non-hook call. The `react/refs` lint rejects ref reads in those closures.

## 6. Tests Required

- Re-render tests changing `onSubmitMeta` and `errorFields`, through both Form submit and `useTenonFormFeedback.submit`. They must fail when the options are frozen at the first render.
- A resolver binding lands on the field it names, an edit retires it, and an `undefined` result stays at form level (`server-feedback.util.test.ts`).
- Falsifiable type negatives in `hooks/use-tenon-form.browser.test.tsx` (each fails without its directive), plus the emitted-declaration consumer.
- Draft notification tests assert a revision advance or subscribed workflow eligibility after each real source mutation/retirement, not only `hasAnyDraft()` (which directly reads the probe and can hide missing notifications). Cover numeric reversion then unfinished text, popup-only Time/DateTime changes, every Tag Escape/Clear/blur/pagehide/hidden/reset route, binding replacement, two Forms and StrictMode without metadata-driven revision loops.
- Mounted lifecycle cases:
  - stale attempt after a newer attempt, reset or unmount;
  - StrictMode double effects;
  - edit and revert, including a parent replacement before a nested field registers and an array item edit under a registered array field;
  - same-value reset;
  - post-ACK failure with no captured error and no repeated write;
  - plain-form focus and Steps positioning parity.

## 7. Wrong vs Correct

Wrong: `getServerFeedback(form).begin(form.options.onSubmitMeta)`, or business code calling `useForm(createManagedFormOptions({...}))`.

Correct: `const form = useTenonForm({...})`; the kit reads the port that the latest committed render installed.
