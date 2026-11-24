# Managed server feedback contracts

## Public behavior

- Server feedback is an explicit opt-in: `useTenonForm({ defaultValues, validators, errorFields, onSubmitMeta, onSubmit })` is a thin hook that calls native `useForm` once and returns that native form with the full model and validator inference and the field members attached, as TanStack `createFormHook` attaches its components, while a plain `useForm` stays native. Each managed attempt uses the `onSubmitMeta` and `errorFields` of the latest committed render. Native `useForm` returns a first-render copy of its options, so the hook keeps the latest managed options in the form's feedback source. Optional `errorFields` maps semantic error codes to model field names, such as `{ [TENON_ERRORS.PASSWORD_REUSED.code]: "newPassword" }`, or to a resolver `(error: TenonRemoteException) => name | undefined` that picks the field from the failure's data, such as the Role editor's name collision by locale; a resolved field behaves like a bound one, and `undefined` keeps the failure at form level. `BAD_REQUEST` issues map to their exact registered path, and root, unknown, numeric and unregistered paths, including a binding to an unregistered field, stay at form level. The managed `onSubmit` receives the native submission with `meta: { data, reportFailure }`: `data` is the business `onSubmitMeta`, exactly `undefined` when absent (a native `meta.origin` read becomes `meta.data.origin`), and `reportFailure(error)` reports a failure that business code catches itself into this attempt. A rejection of the awaited callback enters feedback automatically; business code that swallows a failure reports it explicitly.
- Each native form has one server-feedback source, separate from native `onServer`/errorMap, so native `isValid`, `canSubmit` and Steps Next never see it. Built-in fields, custom `TenonFormItem`, the summary and Steps read it, and translate it while rendering: field validation issues with their rule copy, remote errors with their registry write copy, communication failures with the unconfirmed-write text and any other failure with the generic text. A relevant edit permanently retires a field's issue, and a revert does not bring it back. An edit is relevant when it changes the value at that field's path, through the field itself, a field inside it or a replaced parent; a sibling or another array item is unrelated, and resizing an array affects every issue inside it. An issue whose field value changed while its request was pending is dropped, even when the field registered only afterwards. Form-level issues survive unrelated edits until the next managed attempt or a real reset. A new attempt clears prior feedback before native validation; a real reset, equal values included, clears it and retires late continuations. Feedback ends when its owning Form, or `useTenonFormFeedback` caller, unmounts, so a container keeps that owner mounted while the form is merely hidden.
- Local draft notifications are internal to the existing NumberInput, TagInput, TimePicker and shared DatePicker/ranges owners. A native-store/name/token registration exposes live probes and a numeric revision; actual text/popup changes, including draft-to-draft edits and semantic retirement, notify after their local handling. Workflows subscribe to that revision and reread native equality plus draft presence. Metadata rerenders update probe callbacks without replacing a registration; old binding notifications cannot affect a replacement or another Form. No copied model, public field revision prop or DOM-event-only draft inference is added.
- A native form rendered without TenonForm, such as an inline page form, takes the same lifecycle from `useTenonFormFeedback(form)` while mounted; a page that renders TenonForm uses it too when it presents form-level failures itself or retires the attempt at its ACK. It returns `{ submit, reset, getFieldErrors, formErrors }`: `submit()` runs a managed attempt, or resolves `blocked` while an earlier one is pending, `reset(values?)` is the real reset, `getFieldErrors(field)` lists the field's native errors followed by its server issues and `formErrors` the form-level ones, all untranslated. Business code checks its own workflow guards before calling `submit()`; RPC failures use the managed action key rather than an unconfirmed-write lock. When work after the ACK can still fail, such as PasswordSetup's navigation awaited by the mutation, it retires the attempt with `reset` at the ACK point, so that failure stays out of write feedback. [AccountProfile](../../../apps/admin/src/routes/_app/account/-components/account-profile/account-profile.tsx) and [PasswordSetup](../../../apps/admin/src/routes/_guest/password-setup.tsx) are the reference callers. Because `useTenonForm` is a hook, Admin's `react/refs` lint treats ref reads in its `onSubmit` as it does in `useForm`'s, such as the Steps receipt `ref.current?.prepareSuccess()`.

## 1. Scope / Trigger

Apply when changing `useTenonForm`, the per-form feedback runtime (`utils/server-feedback.util.ts`), FormScope managed submit/reset or its `hasAnyDraft` query, Steps failure routing, `useTenonFormFeedback` adapters, or the overlay hooks built on them. [Public behavior](#public-behavior) owns the public behavior (D-497–D-500, D-512).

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
- Every `begin()` builds a fresh `{ data, reportFailure }`. The wrapped `onSubmit` identifies its attempt by that `reportFailure`. An attempt retired by a reset, feedback retirement or owner unmount fails `enter()` and never reaches business code; its late failure is dropped. A newer attempt cannot start while one is pending ([form submission](form-submission.md#public-behavior)).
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
  - stale attempt after a reset or unmount;
  - StrictMode double effects;
  - edit and revert, including a parent replacement before a nested field registers and an array item edit under a registered array field;
  - same-value reset;
  - post-ACK failure with no captured error and no repeated write;
  - plain-form focus and Steps positioning parity.

## 7. Wrong vs Correct

Wrong: `getServerFeedback(form).begin(form.options.onSubmitMeta)`, or business code calling `useForm(createManagedFormOptions({...}))`.

Correct: `const form = useTenonForm({...})`; the kit reads the port that the latest committed render installed.
