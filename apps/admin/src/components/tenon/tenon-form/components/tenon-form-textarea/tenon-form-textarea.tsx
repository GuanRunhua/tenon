import { cn } from "cn";
import type { ReactNode } from "react";

import { Textarea } from "#/components/ui/textarea.tsx";

import type {
  TenonFormFieldBinding,
  TenonFormTextareaProps,
  TextFieldName,
} from "../../types/tenon-form-fields.types.ts";
import { isTextFieldValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Binds one multi-line text field to the unchanged shadcn Textarea. The control slot spreads
// first, so the binding, associations and the page's top-level attributes always win over an
// untyped object.
export function TenonFormTextarea<Model, Name extends TextFieldName<Model>>({
  field,
  controlProps,
  slotProps,
  ...attributes
}: TenonFormTextareaProps & {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const control = slotProps?.control;
  return (
    <Textarea
      {...control}
      {...controlProps}
      {...attributes}
      // shadcn sizes the Textarea to its content, which ignores rows; explicit rows fix the height.
      className={cn(attributes.rows !== undefined && "field-sizing-fixed", control?.className)}
      // A declared null or undefined displays as empty text and stays in the model until an edit.
      value={typeof field.state.value === "string" ? field.state.value : ""}
      defaultValue={undefined}
      onChange={(event) => {
        control?.onChange?.(event);
        // Line breaks and spaces are written unchanged.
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

// Read-only text keeps its line breaks and spacing as entered.
export function formatTextareaReadOnly(value: unknown): ReactNode {
  if (typeof value !== "string" || value === "") {
    return <TenonFormValueSymbol type="empty" />;
  }
  return <span className="whitespace-pre-wrap">{value}</span>;
}
