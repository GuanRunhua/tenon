import type { ReactNode } from "react";

import { Input } from "#/components/ui/input.tsx";

import type {
  TenonFormFieldBinding,
  TenonFormInputProps,
  TextFieldName,
} from "../../types/tenon-form-fields.types.ts";
import { isTextFieldValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Binds one text field to the unchanged shadcn Input. The control slot spreads first, so the
// binding, associations and the page's top-level attributes always win over an untyped object.
export function TenonFormInput<Model, Name extends TextFieldName<Model>>({
  field,
  controlProps,
  slotProps,
  ...attributes
}: TenonFormInputProps & {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const control = slotProps?.control;
  return (
    <Input
      {...control}
      {...controlProps}
      {...attributes}
      // A declared null or undefined displays as empty text and stays in the model until an edit.
      value={typeof field.state.value === "string" ? field.state.value : ""}
      defaultValue={undefined}
      onChange={(event) => {
        control?.onChange?.(event);
        // The typed text is written unchanged: no trimming and no number conversion.
        const value = event.currentTarget.value;
        if (isTextFieldValue<Model, Name>(value)) {
          field.handleChange(value);
        }
      }}
      onBlur={(event) => {
        control?.onBlur?.(event);
        field.handleBlur();
      }}
    />
  );
}

// Read-only text appears as entered; a password only shows whether one is set.
export function formatInputReadOnly(value: unknown, type: TenonFormInputProps["type"]): ReactNode {
  if (typeof value !== "string" || value === "") {
    return <TenonFormValueSymbol type="empty" />;
  }
  return type === "password" ? <TenonFormValueSymbol type="password" /> : value;
}
