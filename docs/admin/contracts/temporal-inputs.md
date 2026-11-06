# Temporal and suggestion adapter contracts

## 1. Scope / Trigger

Apply when changing TimePicker, DatePicker/DateRangePicker `showTime`, AutoComplete or their shared panel/opening adapter. The public signatures and complete behavior belong to [Forms and server state](../../../docs/admin/application.md#forms-and-server-state); [field validity](field-validity.md) owns how the temporal preset joins caller validators and how the controls write their draft errors.

## 2. Signatures

- A Tenon form exposes TimePicker/AutoComplete and the existing date members with `showTime` as `form.TimePicker`, `form.AutoComplete`, `form.DatePicker` and `form.DateRangePicker`; one native Field/Item owns each model.
- `TimePanel.onChange(part: TimeUnit, unit: string)` reports unit intent. The bound adapter reads `field.store.get().value` before composing the endpoint/clock/range write.

## 3. Contracts

- Date precision constrains real edits, while no-op text, Calendar/clock selection, blur and opening preserve an external Date's exact instant, including a later fold and milliseconds. String values never consume inherited/browser zone resolution; the private Calendar may use UTC.
- Own-write echoes use an explicit marker object, since undefined is a legitimate external value. Binding-name changes retire local text/popup state with a keyed control; unrelated native metadata updates retain drafts.
- Time Clear is an explicit null write even after a partial absent clock. An empty no-op on untouched absence preserves it. Invalid clock units fall back to a valid keyboard entry only; opening never normalizes the model.
- Date showTime uses one local text session tied to its starting native value. Confirm derives the complete single/range candidate and clears pending refs/probes before native handleChange; untouched/no-op endpoints preserve their exact Date objects. Edited partial ranges and gaps cannot confirm, while no-op Confirm preserves cleared range identity and complete bounds/order errors publish then validate. Explicit Clear remains immediate. Under D-504, accepted Escape cancels; outside/compound blur/other closes retain pending text as a visible submit blocker, and ignored controlled close retains the session. An ignored Confirm close never repeats the write. Closed-editor Escape cancels only when pending text exists, otherwise it reaches parent dialogs. If workflow masking closes a portal after a controlled Escape was ignored, retire the unaccepted cancellation/focus intent while keeping the draft, so a later ordinary parent close cannot inherit Escape semantics. Reset/external/capture replacement retires stale sessions; workflow masking closes portals while retaining eligible pending text. Retain native draft/submission protection for complete pending choices and already-running form-level async validation. Ordinary open editing stays quiet; when the native form is already submitting, read its live store state and retain the immediate pending blocker. Open and flush the panel before starting an async-submit regression: batching focus+typing in one act can exercise the pre-open handler and falsely pass. Input Enter confirms a confirmable candidate without submitting, otherwise reports its issue. Calendar/clock Enter selects a part; the footer is type=button and never submits the form. Keep the footer sticky on the opaque popup surface so auto-scrolling the focused clock row cannot clip Confirm below the scrollport.
- showTime change/blur validators check the committed canonical value plus native sync/async business rules; its pending edit guard remains in the owned submit slot/FormScope. Copying a pending message into onBlur leaves the canceled control invalid even after its display restores. Assert isValid/canSubmit immediately after accepted Escape cancellation, before any new submit can mask the stale slot; outside/blur/other closes and ignored controlled close must keep the submit blocker, and independent business blur errors remain. Native successful change/blur validation clears submit errors, so restore the still-active owned pending submit blocker after compound blur/bounds revalidation; never weaken a submit already waiting on form-level async validation.
- Native date revalidation depends on complete effective min/max primitives (Date epoch/local string), separate from Calendar day limits. Same-day clock changes must invalidate and recover in both directions; equal instants in fresh Date objects must not retrigger validation. String Calendar today and Date-only Date limit days use browser-local calendar fields without consulting date.timeZone; string values themselves remain zone-free. Assert exact model/listener preservation and recovery of a previously submitted bounds error. Native submit also validates blur: when full bounds change, revalidate that owned bounds/configuration blur result through native validators so relaxed limits restore validity without clearing business slots.
- Clock scroll lists use a single grid column before an auto-sized Popover measures intrinsic width. Normal inline flow with many `inline-flex w-full` Buttons can inflate that width; the standalone Time popup's fixed width can hide the same defect that expands a combined date-time popup. Verify the combined popup in the browser rather than mirroring its classes in a test.
- AutoComplete uses `loading ? [] : items`, stable native Status/Empty, list mode and real event details. Recheck live workflow eligibility after a caller callback before committing a write or opening.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Date gap / requested-field roundtrip mismatch | Retain model, draft error blocks stale submission |
| Local gap-looking string | Accept literal fields independently of viewer zone |
| Finer Time/local string / untouched finer Date | String stays visible and invalid / Date stays unchanged without precision error |
| Complete representable bound-invalid showTime edit | Keep pending until Confirm; publish once, native field reports bounds |
| Loading suggestions / late workflow lock | No selectable old items / cancel native open or value request |

## 5. Good / Base / Bad Cases

- Good: Sydney `2027-04-04 02:30` writes the first fold; a known later-fold Date remains intact on no-op.
- Base: missing clock units stay draft; complete showTime edits also stay pending until Confirm accepts the whole candidate.
- Bad: rebuilding a Date on display, filling absent clock units, or opening with stale selectable suggestions.

## 6. Tests Required

Keep utility fold/gap and precision cases, mounted capture/current-sibling writes, no-op preservation, explicit Clear versus untouched absence, binding-name/reset retirement, invalid-unit keyboard entry and native AutoComplete Enter/IME/loading/cancellation checks. Keep Confirm/Escape/reopen, outside-dismiss→Save blocking, input Enter confirmation, closed-empty Escape propagation, open unfinished-edit feedback suppression, incomplete-range-endpoint feedback, controlled ignored dismissal, pending submit guards, atomic range completion, native footer activation, no-op absence/finer Date, explicit Clear and Reset/external/capture retirement regressions. Source and independent emitted JSX consumers must retain writable inference and reject managed slots/separate DateTime aliases.

## 7. Wrong vs Correct

Wrong: compose a clicked clock unit with `field.state.value`, reconstruct an unchanged Date, or pass stale items while rendering a loading label.

Correct: compose with the live native value, compare requested displayed fields before Date conversion, and remove loading items from the native collection itself.
