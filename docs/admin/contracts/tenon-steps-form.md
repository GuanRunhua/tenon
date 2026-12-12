# TenonStepsForm

## 1. Scope / Trigger

Use [TenonStepsForm](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form.tsx) for fixed-order business entry over one existing native `useForm`. It composes the semantic TenonForm owner; do not nest another form. Pages still render fields through the form's members, such as `form.Input`. The usable example is `/demo/advanced-forms/steps`; its write and file transport are explicitly simulated.

## 2. Signatures

`steps` is a nonempty list of `{ id, title, description?, fields?, render: ({ values }) => ReactNode }`. Paths are `DeepKeys<Model>` and values retain the complete native model/options/SubmitMeta. Stable IDs address navigation and never enter business values. Infer Model from `form` and optional Result from a result-only `TenonStepsFormHandle<Result>` ref.

```ts
type TenonStepsFormHandle<Result = undefined> = {
  next(): Promise<boolean>;
  previous(): boolean;
  goTo(stepId: string): Promise<boolean>;
  submit(): Promise<void>;
  reset(): boolean;
  prepareSuccess(): ((result?: Result) => Promise<boolean>) | undefined;
};
```

`renderActions` receives these guarded methods, live `values`, `currentStepId`, first/last flags, `isChecking`, `isSubmitting`, `isCompleted`, `readOnly` and `disabled`. `renderSuccess` receives submitted `values`, optional typed `result` and `reset`; independent `onSuccess` receives the same values/result. Existing Form presentation props, `warnWhenUnsavedChanges` and DOM-free Provider defaults apply; `stepperOrientation` is horizontal by default or vertical, independent of field layout, and adds no personal preference.

## 3. Contracts

- Each real registered path has exactly one exact owner; reject duplicate/overlapping ownership and changing topology. A real object control may own its registered parent path without implicitly owning descendants. Display-only confirmation can omit fields and compose TenonDescriptions without duplicate registration. Labels/render-object recreation retain progress.
- Keep editing panels mounted. Inactive presentation is distinct from business `hidden`; preserve native metadata and eligible local input. Next checks current exact paths/drafts without business submit or early future/root blocking. Previous ignores validation; a forward jump to a reached step checks current then goes directly there. Earlier edits retain later values/reached access and retire affected completion. Final submit is last-step-only and checks the complete Form.
- Default, custom and ref operations share one owner. Pending Next/final submission locks editing/navigation/repeats and owned Reset, winning over field false overrides. Owned popups close/retire, including read-only media viewers, while TreeSelect keeps its expansion and loaded branches and Upload keeps its queue and rejections in view; preserve ordinary Number/Date/Tag blur semantics and do not erase a draft by using a disabled remount key. ReadOnly browsing permits every step without checks/default Submit; disabled blocks navigation without loading. Neither idle mode adds a Reset lock. Pending/completed restrictions take precedence.
- In native business `onSubmit`, obtain `const acknowledge = ref.current?.prepareSuccess()` **before** awaiting the actual write, then `await acknowledge?.(result)` only after success. Native resolution/flags are not business ACK. The first live receipt completes once and notifies once; duplicate/stale receipts return false. Notification rejection reaches business code through the receipt and never revokes actual success or retries persistence. The receipt retires the managed attempt at ACK: for a managed form, a failure after the ACK or from an attempt retired by rebinding or unmount is dropped and `submit()` resolves; a failure arriving after external value changes made the workflow attempt obsolete still shows unedited fields' issues, without a step change or focus. A plain native form's rejected `onSubmit` still rejects `submit()`. Values are the actual native immutable submitted reference, not a serialization/clone/deep-freeze guarantee; results stay outside fields.
- Success is terminal until owned Reset/new binding. The live receipt marks the form settled, so page protection reads it clean, submitted values included, until Reset returns it to editing. Custom success replaces the wizard; without it keep final review with Completed. Reset restores native initial values/errors, first step/progress and view cleanup, clearing success context. Enter advances/submits only when a control/Textarea/IME has not consumed it. Owned Enter, submit and reset handling covers the Steps form's own DOM descendants and its own submit/reset events; a caller's portalled Dialog keeps its own Enter and form. Caller `onKeyDown`, `onSubmitCapture` and `onResetCapture` run first, and their `preventDefault()` cancels the owned operation. Caller owns shell closing, payload encoding, API/cache effects and cancellation.

## 4. Validation & Error Matrix

| Condition | Outcome |
| --- | --- |
| Invalid current values or unfinished input | Next returns false; focus the available invalid control or summary. The summary lists the current step's business-hidden/unrendered failures before any submission, without future-step or root errors. No intermediate business submission. |
| Final draft belongs to an inactive reached step | Activate the first declared draft-owning step, then focus its retained control. Do not merely block on Confirm. |
| Final mapped native errors | Activate the first affected step, then focus an available invalid control. Business-hidden/root/unmapped failures remain in summaries; do not auto-reveal hidden fields. |
| Final server failure of a managed form | Activate the step owning the first field with a native error or server issue, then focus once. Root and unregistered failures stay in the summary without a step change. Server feedback never blocks Next or the final retry. |
| Blocked/unknown/no-op navigation | Return false. Submit resolves void after native handling and never reports persistence success. |
| Pending/completed requests | Guard rejects repeat navigation/submission/editing; pending also rejects owned Reset. Keep data and restore permitted interaction on ordinary failure. |
| Rebind/unmount or obsolete values/reset | Retire owned continuation/ACK/finally effects; an unresolved old native validation promise cannot hold a new binding hostage. This is not native cancellation. |

Direct native `form.handleSubmit()`/`form.reset()` retain native bypass semantics and run outside the managed feedback lifecycle. Native async validation can still publish obsolete metadata through raw reset/value changes; Steps freshness guards prevent old workflow decisions, not those writes or server effects already started. Do not patch native methods/options, install a second validator scheduler or clear unrelated error maps.

## 5. Good / Base / Bad Cases

- Base: two bound editing steps and an unregistered Descriptions confirmation, one final native business submission.
- Good: acquire an attempt receipt before the API await, acknowledge the actual write, and reset through the owned action to start again.
- Bad: infer success from `handleSubmit()` resolving, render a second registered copy of a summary field, or treat fieldset disabled as proof that an out-of-tree media/picker popup is locked.

## 6. Tests Required

Keep the [pending](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-pending.browser.test.tsx), [validation](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-validation.browser.test.tsx), [submission/mode](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-submission.browser.test.tsx), [server feedback](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-server-feedback.browser.test.tsx), [configuration](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-config.browser.test.tsx) and [actual public consumer](../../../apps/admin/src/components/tenon/tenon-steps-form/tenon-steps-form-types.test.tsx) regressions, plus affected ordinary Form/member tests. Cover noncontiguous ownership, retained drafts/never-visited fields, final draft/error routing, native listener/payload ownership, false overrides, real portal/ref operations, stale lifetimes/ACKs, notification failure, modes/Reset and stable render identity. Public inference changes need source and isolated emitted-consumer positive/falsifiable-negative checks. Real browser checks exercise representative wide/compact layouts, keyboard/error focus and an owned popup; HTML simulation alone is insufficient.

## 7. Wrong vs Correct

Wrong: run whole-form draft preflight on Confirm and return without moving to its failing inactive field, or leave Upload's read-only Dialog outside workflow retirement. Correct: route to the first exact owner before draft-priority focus, and make every Form-owned media/picker portal consume the same pending/inactive guard while preserving its data/queue owner.

## Implementation contracts

- Final Steps draft preflight must activate the first exact draft-owning step before focus. Returning false on Confirm leaves a retained Date draft hidden. Reproduce through public navigation: reach Confirm, edit incomplete Contact Date, Previous Basic, direct reached Confirm, Submit; assert Contact, retained text and Day focus, with no business write.
- Steps Next never increments native `submissionAttempts`, so the pre-submit summary lists only names the failed check reveals through FormScope `revealErrors`; root and future-step errors wait for a submission, and owned Reset clears the revealed names. Assert a failing business-hidden field is listed and focused while a future field error is not.

## Visual design

### Step forms

[TenonStepsForm](tenon-steps-form.md) uses the existing Tenon Form controls, tokens and focus treatments. Wide horizontal navigation sits above content; vertical uses a left rail and right content/actions. A constrained component container uses equal-width segments with completed/current/upcoming states and native guarded buttons.

Center the current title above the segments and right-align the step count on the same vertical center. The title-to-bar gap is 12px; count separation is 8px. Preserve intrinsic title width and balanced centering where it fits; wrap only when the full row cannot hold title/count/separation. Keep the body step heading beneath compact navigation, as in the approved composition. The thin segment drawing has a token-aware 3px radius cap, separate from its 32px fine/44px coarse hit target. Use typography tokens with their paired line heights.

Keep Previous and an optional Reset together on the left, in that order, with Next/Submit at the right. The primary action owns end alignment; do not position whichever custom child happens to be last. DOM and focus order follow that visual sequence, and narrow content may wrap while the primary remains at the row end. Default Previous and Next/Submit retain stable action width during real Checking/Submitting work. A 150ms fade marks step/success entry; reduced motion changes directly and keeps static busy feedback. Motion never delays navigation or callbacks. Demo tool labels/selectors also keep the absolute 44px coarse floor. Orientation, theme and responsive changes retain progress; success/reset/mode behaviour belongs to the linked application contract.
