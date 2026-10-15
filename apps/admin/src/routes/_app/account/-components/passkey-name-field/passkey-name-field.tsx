import { Field } from "@base-ui/react/field";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";

type PasskeyNameFieldProps = {
  value: string;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  errors: readonly unknown[];
  description?: string;
  inputRef?: Ref<HTMLInputElement>;
};

// Both passkey name forms follow the shared contract rule; an empty name asks for one by name.
export function PasskeyNameField({
  value,
  onValueChange,
  onBlur,
  errors,
  description,
  inputRef,
}: PasskeyNameFieldProps) {
  const { t } = useTranslation(["account", "common"]);
  const error = getFieldErrorMessage(errors, (key, params) =>
    key === "common:validation.required" ? t("passkeys.nameRequired") : t(key, params),
  );
  return (
    <FormField label={t("passkeys.name")} required invalid={error !== undefined} error={error}>
      <Input
        ref={inputRef}
        required
        name="name"
        autoComplete="off"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onBlur={onBlur}
      />
      {description && (
        <Field.Description render={<div />} className="text-sm text-muted-foreground">
          {description}
        </Field.Description>
      )}
    </FormField>
  );
}
