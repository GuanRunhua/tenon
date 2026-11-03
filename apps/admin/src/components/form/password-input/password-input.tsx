import { RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import { cn } from "cn";
import { useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";

type PasswordInputProps = Omit<ComponentProps<typeof Input>, "type"> & {
  isVisible?: boolean;
  onVisibilityChange?: (isVisible: boolean) => void;
};

// The password Input with its show and hide button. Visibility is the caller's when it passes
// isVisible and local otherwise; browsers must not rewrite or spell-check a password either way.
export function PasswordInput({
  isVisible: controlledVisible,
  onVisibilityChange,
  disabled,
  className,
  ...inputProps
}: PasswordInputProps) {
  const { t } = useTranslation();
  const [localVisible, setLocalVisible] = useState(false);
  const isVisible = controlledVisible ?? localVisible;
  return (
    <div className="relative min-w-0 flex-1 basis-[min(100%,12em)]">
      <Input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...inputProps}
        data-form-has-accessory=""
        type={isVisible ? "text" : "password"}
        disabled={disabled}
        className={cn("pr-11 pointer-coarse:pr-12", className)}
      />
      <Button
        type="button"
        data-form-accessory=""
        variant="ghost"
        aria-label={t(isVisible ? "fields.hidePassword" : "fields.showPassword")}
        aria-pressed={isVisible}
        disabled={disabled}
        onClick={() => {
          setLocalVisible(!isVisible);
          onVisibilityChange?.(!isVisible);
        }}
        className="absolute top-0 right-0 h-full w-10 rounded-l-none px-0 text-muted-foreground pointer-coarse:w-11"
      >
        {isVisible ? <RiEyeOffLine aria-hidden="true" /> : <RiEyeLine aria-hidden="true" />}
      </Button>
    </div>
  );
}
