import type { DeepKeys, DeepValue, FieldValidateFn, FieldValidateOrFn } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NumberFormatBase, NumericFormat, useNumericFormat } from "react-number-format";
import type { NumberFormatValues, NumericFormatProps } from "react-number-format";

import { Input } from "#/components/ui/input.tsx";

import { useTenonFormDraft } from "../../hooks/use-tenon-form-draft.ts";
import type {
  NumberInputControlSlot,
  ReadOnlyNumberFieldName,
  TenonFormNumberFieldBinding,
  TenonFormNumberFormat,
  TenonFormNumberInputProps,
} from "../../types/tenon-form-fields.types.ts";
import { runFieldValidator } from "../../utils/field-validator.util.ts";
import { isNumberFieldValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

const NO_CONTROL: NumberInputControlSlot = {};

// Binds one number field to react-number-format over the unchanged shadcn Input, which alone
// parses, formats and places the caret. Only an edit writes the model, so display rounding never
// changes its precision. The control slot spreads first, so the binding, associations and the
// page's top-level props always win over an untyped object.
export function TenonFormNumberInput<Model, Name extends ReadOnlyNumberFieldName<Model>>({
  field,
  controlProps,
  slotProps,
  incompleteMessage,
  preserveDraftOnBlur = false,
  ...attributes
}: TenonFormNumberInputProps & {
  field: TenonFormNumberFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
  incompleteMessage: string;
}) {
  const { ref, onBlur, ...control } = slotProps?.control ?? NO_CONTROL;
  // Whether the visible text is an unfinished draft from an edit, such as "-" or ".". It is view
  // state of this control, not a second value: the model keeps its last number meanwhile.
  const draft = useRef(false);
  const notifyDraft = useTenonFormDraft(field, {
    hasDraft: () => draft.current,
    reportDraft: () => {
      if (!field.state.meta.isTouched) {
        field.setMeta((previous) => ({ ...previous, isTouched: true }));
      }
      field.setErrorMap({ onSubmit: incompleteMessage });
    },
  });
  const store = field.store;
  // allowNegative={false} restricts typing; a negative number already in the model keeps its sign,
  // which react-number-format would otherwise drop from the text.
  const isNegative = typeof field.state.value === "number" && field.state.value < 0;
  // A reset that leaves the model unchanged gives the input no new value, so a remount shows it.
  // Reset is the only way a field with a draft, which the draft touched, becomes untouched again.
  const [revision, setRevision] = useState(0);
  // The notified state is current; the field's state getter may still be the previous one.
  useEffect(() => {
    const subscription = store.subscribe((state) => {
      if (draft.current && !state.meta.isTouched) {
        draft.current = false;
        notifyDraft();
        setRevision((count) => count + 1);
      }
    });
    return () => subscription.unsubscribe();
  }, [store, notifyDraft]);
  // The draft's message goes with it: a message left behind by an unmounted control would describe
  // text that no longer exists and block every submit. The field binding changes with each state
  // change, so this cleanup keys on its stable methods; a new message wording also drops the old one.
  const { getMeta, setErrorMap } = field;
  useEffect(
    () => () => {
      if (getMeta().errorMap.onSubmit === incompleteMessage) {
        setErrorMap({ onSubmit: undefined });
      }
    },
    [getMeta, setErrorMap, incompleteMessage],
  );

  return (
    <DraftNumberFormat
      key={revision}
      hasDraft={() => preserveDraftOnBlur && draft.current}
      {...control}
      {...controlProps}
      {...attributes}
      allowNegative={isNegative || attributes.allowNegative}
      customInput={Input}
      getInputRef={ref}
      type="text"
      displayType="input"
      renderText={undefined}
      // A declared null or undefined displays as empty text and stays in the model until an edit.
      value={typeof field.state.value === "number" ? field.state.value : ""}
      defaultValue={undefined}
      valueIsNumericString={false}
      onValueChange={(values, sourceInfo) => {
        const wasDraft = draft.current;
        // The draft follows the visible text; text formatted from the model is never unfinished.
        draft.current = isUnfinishedNumber(values);
        // Only an edit writes. Formatting the model, a format change and an untouched blur report
        // "prop", so 1.239 shown as 1.24 stays 1.239.
        if (sourceInfo.source === "event") {
          if (draft.current) {
            // Like any typed edit the draft touches the field, so a submit can show its message;
            // the model keeps its last number.
            if (!field.state.meta.isTouched) {
              field.setMeta((previous) => ({ ...previous, isTouched: true }));
            }
          } else {
            // Deleting the text, or a blur that clears a draft, writes null.
            const value = values.value === "" ? null : values.floatValue;
            if (isNumberFieldValue<Model, Name>(value)) {
              field.handleChange(value);
            }
          }
        }
        // The draft's message belongs to the draft, as a server error belongs to its value, so it
        // goes with the draft even while other validation of the new value still fails.
        if (
          wasDraft &&
          !draft.current &&
          field.state.meta.errorMap.onSubmit === incompleteMessage
        ) {
          field.setErrorMap({ onSubmit: undefined });
        }
        if (wasDraft || draft.current) {
          notifyDraft();
        }
      }}
      onBlur={(event) => {
        onBlur?.(event);
        field.handleBlur();
      }}
    />
  );
}

// NumericFormat normally clears a sign or decimal separator on blur. Keep that unresolved text
// in the library's own input state so moving to another field cannot silently commit its old value.
function DraftNumberFormat({
  hasDraft,
  ...props
}: NumericFormatProps & { hasDraft: () => boolean }) {
  const numeric = useNumericFormat(props);
  return (
    <NumberFormatBase
      {...numeric}
      onBlur={(event) => {
        if (hasDraft()) {
          props.onBlur?.(event);
        } else {
          numeric.onBlur?.(event);
        }
      }}
    />
  );
}

// Text with no finite number yet, such as "-", "." or "-.", is unfinished; empty text is a clear.
function isUnfinishedNumber(values: NumberFormatValues) {
  return values.value !== "" && !Number.isFinite(values.floatValue);
}

// Prepends the draft check to the field's own submit validator: while the visible text is an
// unfinished draft, submit validation fails with the draft's message instead of judging the
// unchanged model; otherwise the page's validator, function or Standard Schema, answers as before.
export function createDraftSubmitCheck<Model, Name extends DeepKeys<Model>>(
  validate: undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  hasDraft: () => boolean,
  message: string,
): FieldValidateFn<Model, Name, DeepValue<Model, Name>> {
  return (props) => (hasDraft() ? message : runFieldValidator(validate, props));
}

// Read-only shows the number as the input would, rounding, grouping, prefix and suffix included, and
// 0 as written, and a negative number with its sign even when typing one is not allowed.
// react-number-format's numericFormatter truncates extra decimals, so the text display reuses the
// component's own rounding instead.
export function formatNumberInputReadOnly(
  value: unknown,
  format: TenonFormNumberFormat,
): ReactNode {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return <TenonFormValueSymbol type="empty" />;
  }
  return (
    <NumericFormat
      {...format}
      allowNegative
      displayType="text"
      value={value}
      valueIsNumericString={false}
      renderText={(text) => text}
    />
  );
}
