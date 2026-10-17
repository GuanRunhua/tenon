import type { TFunction } from "i18next";
import { useId } from "react";
import type { ReactNode } from "react";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldLabel } from "#/components/ui/field.tsx";

import type {
  BooleanFieldName,
  TenonFormCheckboxProps,
  TenonFormFieldBinding,
} from "../../types/tenon-form-fields.types.ts";
import { isBooleanFieldValue } from "../../utils/field-value.util.ts";
import { hasContent } from "../../utils/react-node.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Binds one boolean field to the unchanged shadcn Checkbox in a Tenon choice row, which centres it
// in the control height beside a label column. The control slot spreads first, so the binding and
// associations always win over an untyped object.
export function TenonFormCheckbox<Model, Name extends BooleanFieldName<Model>>({
  field,
  controlProps,
  children,
  slotProps,
}: TenonFormCheckboxProps & {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const textId = useId();
  const control = slotProps?.control;
  const hasText = hasContent(children);
  return (
    <div className="tenon-form-choice">
      <Checkbox
        {...control}
        {...controlProps}
        // The accessible name joins the field label and the inline text.
        aria-labelledby={
          hasText ? `${controlProps["aria-labelledby"]} ${textId}` : controlProps["aria-labelledby"]
        }
        // An absent value displays unchecked and stays absent until the user toggles it;
        // indeterminate from the control slot changes only the display.
        checked={field.state.value === true}
        defaultChecked={undefined}
        onCheckedChange={(checked, eventDetails) => {
          control?.onCheckedChange?.(checked, eventDetails);
          // A caller cancellation keeps the model value.
          if (!eventDetails.isCanceled && isBooleanFieldValue<Model, Name>(checked)) {
            field.handleChange(checked);
          }
        }}
        onBlur={(event) => {
          control?.onBlur?.(event);
          field.handleBlur();
        }}
      />
      {hasText && (
        // A native label activates the Base UI hidden input, so clicking the text toggles. The text
        // names an option, so it keeps the ink colour when the field is invalid.
        <FieldLabel id={textId} htmlFor={controlProps.id} className="font-normal text-foreground">
          {children}
        </FieldLabel>
      )}
    </div>
  );
}

// Read-only checkboxes answer Yes or No; an absent value has no answer yet.
export function formatCheckboxReadOnly(
  value: unknown,
  translate: TFunction<["common"]>,
): ReactNode {
  if (typeof value !== "boolean") {
    return <TenonFormValueSymbol type="empty" />;
  }
  return translate(value ? "form.yes" : "form.no");
}
