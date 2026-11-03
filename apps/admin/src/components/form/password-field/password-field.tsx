import { Field } from "@base-ui/react/field";
import type { ReactNode } from "react";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { PasswordInput } from "#/components/form/password-input/password-input.tsx";

type PasswordFieldProps = {
  label: string;
  labelAction?: ReactNode;
  value: string;
  isVisible?: boolean;
  onVisibilityChange?: (value: boolean) => void;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  autoComplete: "current-password" | "new-password";
  enterKeyHint: "next" | "go";
  error?: string;
  disabled: boolean;
  description?: ReactNode;
  accessory?: ReactNode;
};

// Keep label actions separate from the input accessory and its controlled visibility.
export function PasswordField({
  label,
  labelAction,
  value,
  onValueChange,
  onBlur,
  autoComplete,
  enterKeyHint,
  error,
  disabled,
  description,
  accessory,
  isVisible,
  onVisibilityChange,
}: PasswordFieldProps) {
  return (
    <FormField
      label={label}
      labelAction={labelAction}
      required
      invalid={error !== undefined}
      disabled={disabled}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        <PasswordInput
          required
          autoComplete={autoComplete}
          enterKeyHint={enterKeyHint}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onBlur={onBlur}
          disabled={disabled}
          isVisible={isVisible}
          onVisibilityChange={onVisibilityChange}
          className="h-10 pointer-coarse:h-11"
        />
        {accessory}
      </div>
      {description && (
        <Field.Description render={<div />} className="text-sm text-muted-foreground">
          {description}
        </Field.Description>
      )}
      {error && (
        <Field.Error match className="text-sm text-destructive">
          {error}
        </Field.Error>
      )}
    </FormField>
  );
}
