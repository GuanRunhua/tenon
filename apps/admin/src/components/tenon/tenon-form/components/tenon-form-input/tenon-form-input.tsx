import type { ChangeEvent, FocusEvent, ReactNode } from "react";

import { PasswordInput } from "#/components/form/password-input/password-input.tsx";
import { Input } from "#/components/ui/input.tsx";

import type {
  TenonFormFieldBinding,
  TenonFormInputProps,
  TextFieldName,
} from "../../types/tenon-form-fields.types.ts";
import { isTextFieldValue } from "../../utils/field-value.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Binds one text field to the unchanged shadcn Input, or to PasswordInput for a password. The
// control slot spreads first, so the binding, associations and the page's top-level attributes
// always win over an untyped object.
export function TenonFormInput<Model, Name extends TextFieldName<Model>>({
  field,
  controlProps,
  slotProps,
  passwordVisible,
  onPasswordVisibleChange,
  ...attributes
}: TenonFormInputProps & {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const control = slotProps?.control;
  const { type, ...inputProps } = {
    ...control,
    ...controlProps,
    ...attributes,
    // A declared null or undefined displays as empty text and stays in the model until an edit.
    value: typeof field.state.value === "string" ? field.state.value : "",
    defaultValue: undefined,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      control?.onChange?.(event);
      // The typed text is written unchanged: no trimming and no number conversion.
      const value = event.currentTarget.value;
      if (isTextFieldValue<Model, Name>(value)) {
        field.handleChange(value);
      }
    },
    onBlur: (event: FocusEvent<HTMLInputElement>) => {
      control?.onBlur?.(event);
      field.handleBlur();
    },
  };
  return type === "password" ? (
    <PasswordInput
      {...inputProps}
      isVisible={passwordVisible}
      onVisibilityChange={onPasswordVisibleChange}
    />
  ) : (
    <Input {...inputProps} type={type} />
  );
}

// Read-only text appears as entered; a password only shows whether one is set.
export function formatInputReadOnly(value: unknown, type: TenonFormInputProps["type"]): ReactNode {
  if (typeof value !== "string" || value === "") {
    return <TenonFormValueSymbol type="empty" />;
  }
  return type === "password" ? <TenonFormValueSymbol type="password" /> : value;
}
