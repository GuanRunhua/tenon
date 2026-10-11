import { Field } from "@base-ui/react/field";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";

type SetupEmailFieldProps = {
  checked: boolean;
  onChange: (value: boolean) => void;
  errors: readonly unknown[];
};
// Both credential operations use the same optional setup-mail copy and control.
export function SetupEmailField({ checked, onChange, errors }: SetupEmailFieldProps) {
  const checkboxId = useId();
  const { t } = useTranslation(["user", "common"]);
  return (
    <FormField label={t("setupEmail.label")} required={false} invalid={errors.length > 0}>
      <label
        htmlFor={checkboxId}
        className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium pointer-coarse:min-h-11"
      >
        <Checkbox id={checkboxId} checked={checked} onCheckedChange={onChange} />
        <span className="sr-only">{t("setupEmail.label")}</span>
      </label>
      <Field.Description className="pl-6.5 text-sm text-muted-foreground">
        {t("setupEmail.help")}
      </Field.Description>
      {errors.length > 0 && (
        <Field.Error match className="text-sm text-destructive">
          {getUserFieldError(errors, t)}
        </Field.Error>
      )}
    </FormField>
  );
}
