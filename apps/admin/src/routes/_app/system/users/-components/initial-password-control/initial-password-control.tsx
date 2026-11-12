import { RiShuffleLine } from "@remixicon/react";
import { useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { PasswordInput } from "#/components/form/password-input/password-input.tsx";
import { Button } from "#/components/ui/button.tsx";
import { generatePassword } from "#/routes/_app/system/users/-utils/generate-password.util.ts";

type InitialPasswordControlProps = Omit<
  ComponentProps<typeof PasswordInput>,
  "value" | "onChange" | "isVisible" | "onVisibilityChange"
> & {
  value: string;
  onValueChange: (value: string) => void;
};

// The custom control a TenonFormItem renders for an initial password. Generate writes the readable
// generator's value and reveals it, so it can be checked before saving.
export function InitialPasswordControl({
  onValueChange,
  disabled,
  ...inputProps
}: InitialPasswordControlProps) {
  const { t } = useTranslation(["user"]);
  const [isVisible, setIsVisible] = useState(false);
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-2">
      <PasswordInput
        {...inputProps}
        autoComplete="new-password"
        enterKeyHint="go"
        disabled={disabled}
        isVisible={isVisible}
        onVisibilityChange={setIsVisible}
        onChange={(event) => onValueChange(event.target.value)}
      />
      <Button
        type="button"
        variant="outline"
        data-form-action=""
        className="shrink-0"
        disabled={disabled}
        onClick={() => {
          onValueChange(generatePassword());
          setIsVisible(true);
        }}
      >
        <RiShuffleLine aria-hidden="true" />
        {t("password.generate")}
      </Button>
    </div>
  );
}
