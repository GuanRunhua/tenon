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
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
      <PasswordField
        {...props}
        isVisible={isVisible}
        onVisibilityChange={setIsVisible}
        label={t("common:credentials.password")}
        autoComplete="new-password"
        enterKeyHint="go"
        description={t("password.rule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_LENGTH })}
      />
      <Button
        type="button"
        variant="outline"
        disabled={props.disabled}
        className="mt-7 h-10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        onClick={() => {
          props.onValueChange(generatePassword());
          setIsVisible(true);
        }}
      >
        <RiShuffleLine aria-hidden="true" />
        {t("password.generate")}
      </Button>
    </div>
  );
}
