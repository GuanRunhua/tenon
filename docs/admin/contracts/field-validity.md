# Field validity contracts

## Public behavior

- Native draft/validation subscriptions depend on stable field stores and native methods, rather than React Form's extended FieldApi wrapper, whose identity changes with metadata. A wrapper change must not retire active editing; native reset (equal values included) and the member's documented retirement events do. A synthesized async submit guard preserves the corresponding sync caller result under `asyncAlways` without invoking that caller again; an explicit caller async callback keeps native precedence. Guard cleanup replaces only its owned failure, preserving later business/native errors.

## 1. Scope / Trigger

Apply when changing `tenon-form/factories/field-validity.factory.ts`, `hooks/use-field-validity.ts`, the Item's kit-internal `validity` option, or how NumberInput, TimePicker, DatePicker/DateRangePicker, Slider, CheckboxGroup, Cascader, TagInput or Upload join an intrinsic check with the caller's `validators` or write a draft error. Domain rules stay in [temporal inputs](temporal-inputs.md), [TenonFormTimePicker](tenon-form-time-picker.md), [TenonFormDatePicker](tenon-form-date-picker.md) and [Slider](slider.md); [server feedback](server-feedback.md) owns server issues and the draft probes the scope registry holds (D-693 to D-696, D-703).

## 2. Signatures

- `useFieldValidity(form, name, preset)` gives a member its instance. The instance follows the form store, the name and the preset kind; every commit updates its binding and preset, so changed bounds, translations, allowances or Upload configuration republish on the same instance. It returns the instance with `retirement`, which bumps when clearing touched retires the field, for remount keys.
- Presets; each member's domain rules stay in its check:
  - `{ kind: "temporal", checkValue, draftOnEdit }`: TimePicker (`draftOnEdit: true`), DatePicker and DateRangePicker (`draftOnEdit: !showTime`).
  - `{ kind: "constraint", check(value, draft), activation: "touch" | "submit" }`: Slider, CheckboxGroup, Cascader (`touch`); TagInput, Upload (`submit`).
  - `{ kind: "numberDraft", message }`: NumberInput.
- The instance:
  - `validators<Model, Name>(caller)` returns the slots the preset replaces, typed as native function types; the member spreads them over the caller's validators and passes the result to the Item. The hook binds it to the render's preset.
  - `selectErrors(errorMap, serverErrors)` chooses the errors the row shows; the Item calls it through its `validity` option. The hook binds it to the render's preset.
  - `publish(force?)`, `setDraftError(message)`, `retireDraftError(message)`, `setDraft(text)`, `getDraft()`.
- The Item's `validity` option is kit-internal: the public `form.Item` and `useTenonFormFields(form).TenonFormItem` types omit it.

## 3. Contracts

- Each member owns its instance; Upload's lives in `useUploadField`. The Item renders no control while hidden or read-only, so an instance there would stop working; the Item only selects errors with it.
- Slots and merging:

  | Preset | Slots it replaces | Merge |
  | --- | --- | --- |
  | `temporal` | every slot but `onMount`; `onChangeAsync`, `onBlurAsync`, `onDynamic`, `onDynamicAsync` only when the caller gave them | the intrinsic error alone, else the caller's result |
  | `constraint` | `onSubmit`, `onSubmitAsync` | the intrinsic failure first, then the caller's errors |
  | `numberDraft` | `onSubmit` | while drafted the message alone, and the caller is skipped |

- Temporal and NumberInput wrappers and the Item's error selection use the preset of the render that built them, as that render's closures did: native validation stores a field's wrappers when a pass starts and may call them after later commits, behind form validation and a debounce. A constraint reads its current check, as the guard did. Temporal checks read the live field value and draft error. Submit and dynamic slots check the registry's draft error first; change and blur slots do so only with `draftOnEdit`, since a showTime draft owns a separate submit blocker. Temporal errors appear only through validators and the controls' explicit draft calls; the instance never republishes them on its own.
- Constraint activation is `force || submissionAttempts > 0 || (touch ? isTouched : owns a result)`. A submit-mode field that just reported a forced preflight draft, before the native attempt counts itself, stays active while it owns that result.
- Exact-owned retirement: the instance retires a submit slot only while it holds the exact array it published, and restores the caller's part. A newer caller failure in the slot survives. Native validation clears a submit slot on a later passing pass; the next store notification republishes a still-failing constraint.
- The handoff: each `onSubmit` pass keeps its value and caller result. An `onSubmitAsync` pass without a caller async validator reuses that result while the live value is `Object.is` the kept one; otherwise it runs the caller's async validator. Then the preset's merge applies, and `asyncAlways` keeps native precedence.
- NumberInput hides the field's other native and server errors while its draft message holds the submit slot; they show again once the draft resolves.
- Controls keep their draft text, timing and probes; only the writes go through the instance. `setDraftError(message)` writes the submit slot unconditionally, `undefined` included, as a date repair needs. `retireDraftError(message)` removes it only while the slot still holds that message.
- TagInput's raw text lives in the instance: any non-empty text, whitespace included, touches the field, and clearing touched empties the text synchronously before the field retires, so the probe reports no draft before any remount. Its pending check reads that text.
- Activation reads native `submissionAttempts` through one accessor. Drafts come from the scope registry's probes; the `checkDrafts()` preflight publishes them before any validator runs.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Temporal check fails | the intrinsic message alone in that slot |
| Constraint fails in a submit pass | `[failure, ...callerErrors]` in `onSubmit` |
| Touch constraint becomes touched | the failure publishes at once |
| Submit constraint touched, never submitted | nothing until an attempt, a forced report or an owned result |
| Owned failure resolves | the slot returns to the caller's part |
| Caller writes a newer failure | it survives the next retirement |
| NumberInput drafted | `onSubmit` is the message alone; other errors hidden |
| Async pass, no caller async validator, value unchanged | the sync caller result, merged |
| Clearing touched on a constraint field | text emptied, owned result dropped, `retirement` bumps |

## 5. Good / Base / Bad Cases

- Good: a member calls `useFieldValidity`, spreads `validity.validators(validators)` over the caller's validators and passes `validity` to the Item and to the control that writes drafts.
- Base: Upload passes the instance `useUploadField` returns; queue updates call `validity.publish()`, and its remount keys keep its own work-retirement counter.
- Bad: a control writes `setErrorMap({ onSubmit })` or compares `errorMap.onSubmit` itself, or a member wraps a native validator slot by hand.

## 6. Tests Required

- `field-validity.factory.test.ts` (Node, real `FormApi` and `FieldApi`, a registry from `createFormDraftOwner`) covers each preset's slots and merge, activation including a forced preflight, exact-owned retirement, touched retirement, `update`, the handoff and the draft-error calls; each rule was shown to fail a test when broken.
- The public-type tests reject `validity` on `form.Item` and on `useTenonFormFields(form).TenonFormItem`.
- Browser Mode member tests cover each member's lifecycle and domain, and Upload's noneditable republish.

## 7. Wrong vs Correct

Wrong: keep an intrinsic check in a ref that a hand-written slot wrapper reads, and clear its error by comparing the slot in the control.

Correct: declare the preset through `useFieldValidity`, let the instance own slot coverage, merging, publication and retirement, and call `setDraftError`/`retireDraftError` from the control where its timing decides.
