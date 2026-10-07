import { Field } from "@base-ui/react/field";
import { useTranslation } from "react-i18next";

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
    <Field.Root invalid={errors.length > 0} className="grid gap-2">
      <Field.Label className="text-sm font-medium">{t("fields.name")}</Field.Label>
      <Input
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
    </Field.Root>
  );
}
