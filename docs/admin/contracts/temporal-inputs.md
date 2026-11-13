# Temporal and suggestion adapter contracts

## 1. Scope / Trigger

Apply when changing TimePicker, DatePicker/DateRangePicker `showTime`, AutoComplete or their shared panel/opening adapter. The public signatures and complete behavior belong to [TenonFormTimePicker](tenon-form-time-picker.md), [TenonFormDatePicker](tenon-form-date-picker.md) and [TenonFormAutoComplete](tenon-form-autocomplete.md); [field validity](field-validity.md) owns how the temporal preset joins caller validators and how the controls write their draft errors.

## 2. Signatures

- A Tenon form exposes TimePicker/AutoComplete and the existing date members with `showTime` as `form.TimePicker`, `form.AutoComplete`, `form.DatePicker` and `form.DateRangePicker`; one native Field/Item owns each model.
- `TimePanel.onChange(part: TimeUnit, unit: string)` reports unit intent. The bound adapter reads `field.store.get().value` before composing the endpoint/clock/range write.

## 3. Contracts

- Own-write echoes use an explicit marker object, since undefined is a legitimate external value. Binding-name changes retire local text/popup state with a keyed control; unrelated native metadata updates retain drafts.
- Clock scroll lists use a single grid column before an auto-sized Popover measures intrinsic width. Normal inline flow with many `inline-flex w-full` Buttons can inflate that width; the standalone Time popup's fixed width can hide the same defect that expands a combined date-time popup. Verify the combined popup in the browser rather than mirroring its classes in a test.

## 4. Validation & Error Matrix

| Condition | Result |
| --- | --- |
| Finer Time/local string / untouched finer Date | String stays fully visible, unchanged and invalid / Date stays unchanged without precision error |

## 5. Good / Base / Bad Cases

- Base: missing clock units stay draft; complete showTime edits also stay pending until Confirm accepts the whole candidate.
- Bad: rebuilding a Date on display, filling absent clock units, or opening with stale selectable suggestions.

## 6. Tests Required

Keep utility fold/gap and precision cases, mounted capture/current-sibling writes, no-op preservation, explicit Clear versus untouched absence, binding-name/reset retirement, invalid-unit keyboard entry and native AutoComplete Enter/IME/loading/cancellation checks. Keep Confirm/Escape/reopen, outside-dismiss→Save blocking, input Enter confirmation, closed-empty Escape propagation, open unfinished-edit feedback suppression, incomplete-range-endpoint feedback, controlled ignored dismissal, pending submit guards, atomic range completion, native footer activation, no-op absence/finer Date, explicit Clear and Reset/external/capture retirement regressions. Source and independent emitted JSX consumers must retain writable inference and reject managed slots/separate DateTime aliases.

## 7. Wrong vs Correct

Wrong: compose a clicked clock unit with `field.state.value`, reconstruct an unchanged Date, or pass stale items while rendering a loading label.

Correct: compose with the live native value, compare requested displayed fields before Date conversion, and remove loading items from the native collection itself.
