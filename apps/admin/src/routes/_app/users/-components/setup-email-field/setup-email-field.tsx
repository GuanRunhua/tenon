import { Field } from "@base-ui/react/field";
import { useTranslation } from "react-i18next";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import { getUserFieldError } from "#/routes/_app/users/-utils/user-form-error.util.ts";

type SetupEmailFieldProps = {
  checked: boolean;
  onChange: (value: boolean) => void;
  errors: readonly unknown[];
};
// Both credential operations use the same optional setup-mail copy and control.
export function SetupEmailField({ checked, onChange, errors }: SetupEmailFieldProps) {
  const { t } = useTranslation(["user", "common"]);
  return (
    <Field.Root invalid={errors.length > 0} className="grid gap-1">
      <Field.Label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium pointer-coarse:min-h-11">
        <Checkbox checked={checked} onCheckedChange={onChange} />
        {t("setupEmail.label")}
      </Field.Label>
      <Field.Description className="pl-6.5 text-sm text-muted-foreground">
        {t("setupEmail.help")}
      </Field.Description>
      {errors.length > 0 && (
        <Field.Error match className="text-sm text-destructive">
          {getUserFieldError(errors, t)}
        </Field.Error>
      )}
    </Field.Root>
  );
}
