import { RiShuffleLine } from "@remixicon/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { PasswordField } from "#/components/form/password-field/password-field.tsx";
import { Button } from "#/components/ui/button.tsx";
import { generatePassword } from "#/routes/_app/users/-utils/generate-password.util.ts";
import { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH } from "@tenon/contracts/schemas";

type InitialPasswordFieldProps = {
  value: string;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
  disabled: boolean;
};
// Create and reset share the readable generator and the contract's existing password requirements.
export function InitialPasswordField(props: InitialPasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);
  const { t } = useTranslation(["user", "common"]);
  return (
    <>
      <PasswordField
        {...props}
        isVisible={isVisible}
        onVisibilityChange={setIsVisible}
        label={t("common:credentials.password")}
        autoComplete="new-password"
        enterKeyHint="go"
        description={t("password.rule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })}
        accessory={
          <Button
            type="button"
            variant="outline"
            disabled={props.disabled}
            data-form-action=""
            className="shrink-0 focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              props.onValueChange(generatePassword());
              setIsVisible(true);
            }}
          >
            <RiShuffleLine aria-hidden="true" />
            {t("password.generate")}
          </Button>
        }
      />
    </>
  );
}
