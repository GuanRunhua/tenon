# Slider ownership and lifecycle contracts

## 1. Scope / Trigger

Apply when changing standalone TenonSlider, the bound TenonFormSlider, numeric-domain helpers or their completion/reset/lock integration. [Slider](../../../docs/admin/application.md#slider) owns the public API and behavior; [Tenon Forms](../../../apps/admin/DESIGN.md#tenon-forms) owns presentation.

## 2. Signatures

- Standalone `value`/`onValueChange` are required: number, or `range: true` with an exact readonly two-number input and a mutable two-number callback value. `onValueCommitted` has the same numeric shape.
- `form.Slider`, the `TenonFormSlider` member a Tenon form carries, binds an ordinary number or exact numeric tuple name, preserving the twelve native Form generics and field validators/listeners. Whole-name unions must be writable for every possible name; no value/form/store override is public.
- One shared `TenonSliderOptions` owns `min`, `max`, `step`, marks and formatting. The adapter imports the standalone owner; standalone source imports no Form member, config, scope or TanStack Form state.

## 3. Contracts

- Native `thumbAlignment="center"` positions valid thumbs directly from their percentage, including while a Steps panel is hidden. Base UI1.8 edge alignment waits for measured inset state: repeated real first-RAF checks still failed after a private activation remount, and an enabled retained input was visibility-hidden during native Form error focus. Preserve the same native engine with centre alignment; keep the shared Form focus owner and ordinary binding/Reset ownership unchanged. Endpoint centres move half the drawing width outward compared with edge alignment (6px at root16), while D-524/D-529 composition and drawing size stay fixed.
- The caller/native Form owns the canonical value. Domain defaults configure the control and never initialize, clamp, sort or normalize data. Native stepping, collision and zero-gap equality remain one engine.
- Completion requires an actual accepted write in the current operation. Standalone ownership changes begin at committed value props (D-539). Queued parent requests follow React ordering. A matching future external prop cannot accept an earlier refused proposal. The public React `flushSync` boundary observes accepted commits within the change callback; an end-of-event equality window is insufficient because a parent capture handler can queue an equal external replacement. Keep heavy unrelated work outside the callback.
- Own echoes retain a gesture; committed external values, domain/editability changes, cancellation and unmount retire it without rollback or stale completion. A released refused/no-op operation must clear press ownership so the next real drag cannot complete early. Label/formatter-only updates preserve the operation.
- The adapter reads `field.store.get()` and workflow `canInteract()` at mutation time, marks own writes and retires old store/name ownership synchronously. Effective `readOnly`, `disabled` or a newly acquired capture-phase lock refuses the proposal. Held overlay lock retires interaction without a key/remount or focus loss; Steps keeps its disabled presentation. Never rely on native range `readonly` or the overlay shield alone: direct range changes and an already captured drag can bypass the shield.
- Existing scope Reset registration owns semantic DOM/overlay/Steps Reset, including equal values. Direct native resets use the existing value/touched observation limit. No acknowledgement, reset token, ref or testing prop is added to the public control.
- The intrinsic constraint ([field validity](field-validity.md), touch activation) lives in the member, outside hidden/read-only presentation. Read-only waives only Slider-owned domain failure; business validators and hidden/disabled registration remain native. Managed feedback still belongs to Item: `budget.1` is form-level unless a code maps to `budget`, and either endpoint edit retires that mapped issue.
- Keep the composite association/measurement marker and take only the form's control height, radius, resting stroke colour and text size; the slider's stylesheet clears the border width, background and block padding. Otherwise the first band shifts below the label by an input's border plus padding. Verify the first line against the track centre with the actual Admin CSS.
- The Slider declares `min-width: min(15rem, 100%)`. Shared field measurement reads the computed `min(<px>, 100%)` absolute arm as the intended stacking minimum, alongside ordinary pixel minima. The percentage cap fits a very narrow stacked column; allocated control width does not lower the reflow threshold. Cover both native and legacy rows, exact-boundary wide restoration and repeated constrained measurement with value/node/focus retained.
- Both actual native inputs carry helper/error descriptions and merged invalid state. Distinct endpoint labels must not be overridden by the common field `aria-labelledby`; the composite group retains the field name. Label/error focus uses the existing `data-form-composite` and actual `data-option` input target, with one blur boundary.

## 4. Validation / Error Matrix

| Input or event | Result |
| --- | --- |
| Nonfinite/inverted bounds, nonpositive step, unaligned span | Explicit configuration failure, before presentation |
| Off-grid/out-of-domain editable model | Native intrinsic feedback; preserve canonical value |
| Historical read-only anomaly | Shared raw formatting; business validation remains |
| Refused/no-op/cancelled/retired operation | No normal completion or rollback |
| Pending overlay touch | Native nonpassive capture prevents write and focus movement |
| Endpoint server path without explicit code mapping | Form-level feedback, no invented endpoint field |

## 5. Good / Base / Bad Cases

- Good: an ordinary controlled parent accepts by setting its numeric value in `onValueChange`; Form binds the same control to native `handleChange` under live ownership guards.
- Base: two equal range endpoints use the native upper target plus keyboard/move-upper-first operation, with no extra grip or minimum gap.
- Bad: treating every later equal prop as acceptance, copying Form values into a second store, remounting when an overlay lock starts, or adding a production seam whose only consumer is a test.

## 6. Tests Required

- Source and emitted-declaration consumers, isolated unsuppressed negative fixtures, exact scalar/tuple and whole-name-union inference, and the standalone Form-import fence.
- A real controlled parent: accept/refuse, capture-phase equal external replacement, committed external replacement during an accepting drag, own echo, release/no-op/next-drag, key completion, touch normal/cancel and blur/unmount.
- A real bound Form: canonical values/metadata/listeners, business/intrinsic validation, read-only/hidden/disabled, binding/external retirement and all semantic Reset owners.
- Overlay/Steps capture-acquired locks, direct range changes and active drag retirement; keep overlay node/focus identity and prove a fresh edit completes after failed-save release. Preserve portal DOM containment.
- Browser: first-frame hidden Steps activation, mouse/CDP touch/key/range pending refusal, actual error/label focus and AX endpoint names/descriptions, responsive/preset/dark layouts and coarse thumb boxes at root14/enlarged roots. Emulation is not physical-device evidence.

## 7. Wrong vs Correct

Wrong: `if (next === latestValue) onValueCommitted(next)` after any future render, or `key={interaction.isLocked}` on the held field.

Correct: attribute acceptance to the current callback boundary, retire on committed external ownership, and use `isInteractionBlocked` plus the adapter's live guard to preserve enabled focus under a held lock.
