# Form submission contracts

## Public behavior

- TenonForm's semantic submit (Enter or a submit button) and Reset run managed attempts for a managed form. Raw `form.handleSubmit()`/`form.reset()` stay native and run outside the managed lifecycle: a raw submit's failure rejects (its default `reportFailure` rethrows), and neither call clears form-level feedback or retires late continuations. Resolving a managed submit means the attempt ended, not that the write persisted; ACK, success and post-ACK recovery stay with business code; the [form submission module](form-submission.md) owns the managed RPC action key.
- Workflow business outcomes come from the form submission module: every managed attempt records its own outcome, and a workflow acts on its `submit().result` ([form submission](form-submission.md)). Only `completed` permits success exit; `kept-open`, `failed`, `retired` and `blocked` do not. This is internal ownership, not a second business ACK API.

## 1. Scope / Trigger

Apply when changing `tenon-form/factories/form-submission.factory.ts`, the managed `onSubmit` wrapper in `createManagedFormOptions`, FormScope `submit()`/`isCurrentSubmission()`, `useTenonFormFeedback(form).submit()`, or a workflow that reads a submission's result: the overlay shell, the editable row owner and TenonStepsForm. [Server feedback](server-feedback.md) owns attempt liveness and failure reporting; [overlay forms](overlay-forms.md) owns when an overlay closes (D-685 to D-689, D-697, D-698).

## 2. Signatures

- `getFormSubmission(form)`, one module per `form.store`:
  - `start(): { token, result }` starts a submission and returns its token synchronously, before business `onSubmit` can run.
  - `isCurrent(token)` tells whether that submission is still the form's latest native submission.
  - `idempotencyKey(): string` lazily issues the action UUID. The managed wrapper passes it to business code as `submission.idempotencyKey`, separate from submission identity.
  - `record(outcome)` is called only by the managed `onSubmit` wrapper; it also accepts `"unconfirmed"` for key retention.
- `FormSubmission = { token: symbol | undefined; result: Promise<FormSubmitResult> }`. `token` is `undefined` only for `blocked`; `result` rejects only when an exception escaped uncaptured.
- `FormSubmitResult`:
  - `completed`: a managed attempt's business `onSubmit` resolved and the attempt is still live.
  - `kept-open`: business `onSubmit` returned `false`.
  - `failed`: native validation failed, or a live managed attempt captured a failure.
  - `retired`: a scope reset, a newer attempt or owner end overtook a managed attempt.
  - `settled`: a plain native form's submission succeeded.
  - `blocked`: the FormScope refused to start, because the page guard is sealed or a control holds an unfinished draft.
- FormScope `submit(): FormSubmission` and `isCurrentSubmission(token)`; `useTenonFormFeedback(form).submit(): FormSubmission`, which never returns `blocked`.

## 3. Contracts

- Retirement comes before completion: a managed attempt that ServerFeedback no longer treats as live resolves `retired`, even when its business callback finished. Owners of their own acknowledgement (Profile, Steps) read completion from it, never from the result.
- Only `completed` permits an overlay to close or a row to end; `settled` never does. A plain form's native rejection still asks for focus in the FormScope before it propagates.
- The wrapper reports a thrown business failure once; if reporting itself throws, the submission rejects.
- The token identifies a submission for an owner that checks it mid-callback, such as Steps' `prepareSuccess`. It never decides a managed result. A native submit the module did not start invalidates it for good; a native reset does not, so business code may call `formApi.reset()` inside `onSubmit` and still complete.
- Limit: the module sees only the counts the store delivers. When a reset and a raw native submit reach it as one store notification, inside a `batch` or nested in another notification, and leave the count at or below the last one it saw, the submit is invisible; inside `start()`'s own dispatch the same holds only when they net to exactly one increment. Kit code never resets and submits together.
- Accepted differences from the former outcome log (D-697, D-698): a raw `handleSubmit()` or raw `reset()` while a managed overlay or row attempt is still in native validation no longer hides its result; a throwing report rejects in overlay and row forms too; a raw reset inside Steps' `onSubmit` before `prepareSuccess` leaves the decision to Steps' freshness check.

### RPC action key

The per-store module retains a key only after an unconfirmed managed business attempt, following [manual retry](../management-actions.md#write-keys-and-manual-retry). Its values subscription retires the key on an observed structural value change outside native `isSubmitting`; edit then revert still retires it. Closing the form drops its store/module. Native setters during submission do not create a new action.

Only the latest submission that actually entered business code can retire the key when it settles. Normal returns (`completed` or `kept-open`) and ordinary failures retire it; a superseded completion cannot clear a newer action's key. Validation or draft blocking sends no request and does not retire a retained key. A raw `handleSubmit()` on a `useTenonForm`-family form still passes through `createManagedFormOptions`, which supplies a fresh UUID per business invocation without managed retention. A plain native FormApi gains no key; native rejection behavior stays unchanged. [Server feedback](server-feedback.md) owns the single classification boundary; business callbacks pass the key and rethrow failures without reporting outcomes themselves.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Managed callback resolves, attempt live | `completed`, or `kept-open` for `false` |
| Native validation fails | `failed`; business code never runs |
| Business code throws a failure the reporter captures | `failed` |
| The reporter throws | `result` rejects with that error |
| Scope reset, newer attempt or owner end before the result | `retired` |
| Plain form submits | `settled`, `failed`, or a rejection after focus |
| Sealed page or unfinished draft | `blocked`, `token` undefined, nothing submitted |
| Raw native submit after `start()` | `isCurrent(token)` false; a managed result is unchanged |

## 5. Good / Base / Bad Cases

- Good: the overlay awaits `scope.submit().result` and closes only on `completed`.
- Base: Steps keeps `submit().token` on its attempt and checks `scope.isCurrentSubmission(token)` in `prepareSuccess`.
- Bad: reading `submissionAttempts` or `isSubmitSuccessful` to decide whether a workflow's own submission completed.

## 6. Tests Required

- `form-submission.factory.test.ts` (Node) covers every result, the token rules, reentrant submits during a dispatch and a throwing report, with real `FormApi` instances.
- Key tests cover unchanged unconfirmed retry, observed edit/revert, ordinary rejection/success, validation without business invocation and stale completion against a newer key.
- Browser Mode tests cover the FormScope's `blocked` and plain-rejection focus, the `useTenonFormFeedback` wiring, and the overlay, row, Steps and Profile workflows.

## 7. Wrong vs Correct

Wrong: number attempts by `submissionAttempts` and look the outcome up afterwards; a native reset reuses the numbers.

Correct: take `{ token, result }` from `submit()`, act on `result`, and check `isCurrentSubmission(token)` only where an owner must confirm identity mid-callback.
