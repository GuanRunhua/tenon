import { Field } from "@base-ui/react/field";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";

type EmailFieldProps = {
  value: string;
  autoFocus?: boolean;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
  disabled: boolean;
  enterKeyHint: "next" | "send";
  autoComplete?: "username" | "username webauthn";
};

export function EmailField({
  value,
  onValueChange,
  onBlur,
  error,
  disabled,
  enterKeyHint,
  autoFocus = true,
  autoComplete = "username",
}: EmailFieldProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Focus only with a precise pointer: on touch screens it would open the keyboard over the page.
    if (autoFocus && matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);
  return (
    <FormField label={t("fields.email")} required invalid={error !== undefined} disabled={disabled}>
      <Input
        required
        ref={inputRef}
        type="email"
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="email"
        enterKeyHint={enterKeyHint}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onBlur={onBlur}
        className="h-10 pointer-coarse:h-11"
      />
      {error && (
        <Field.Error match className="text-sm text-destructive">
          {error}
        </Field.Error>
      )}
    </FormField>
  );
}
