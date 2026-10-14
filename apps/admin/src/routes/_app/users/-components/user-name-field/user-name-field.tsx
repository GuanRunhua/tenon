import { Field } from "@base-ui/react/field";
import { useTranslation } from "react-i18next";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";

type UserNameFieldProps = {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  errors: readonly unknown[];
};
// Creation and rename keep the same labelled name field and structured validation presentation.
export function UserNameField({ value, onChange, onBlur, errors }: UserNameFieldProps) {
  const { t } = useTranslation(["user", "common"]);
  return (
    <FormField label={t("common:fields.name")} required invalid={errors.length > 0}>
      <Input
        required
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="h-10 pointer-coarse:h-11"
      />
      {errors.length > 0 && (
        <Field.Error match className="text-sm text-destructive">
          {getUserFieldError(errors, t)}
        </Field.Error>
      )}
    </FormField>
  );
}
