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
        type={isVisible ? "text" : "password"}
        disabled={disabled}
        // The text clears the visibility button, which is as wide as the control is tall in a form;
        // outside one the fallbacks give `pr-11`, or `pr-12` on coarse pointers.
        className={cn(
          "pr-[calc(var(--form-control-min-height,--spacing(9))+(--spacing(2)))] pointer-coarse:pr-[calc(var(--form-control-min-height,--spacing(10))+(--spacing(2)))]",
          className,
        )}
      />
      <Button
        type="button"
        variant="ghost"
        aria-label={t(isVisible ? "fields.hidePassword" : "fields.showPassword")}
        aria-pressed={isVisible}
        disabled={disabled}
        onClick={() => {
          setLocalVisible(!isVisible);
          onVisibilityChange?.(!isVisible);
        }}
        className="absolute top-0 right-0 h-full w-10 rounded-l-none px-0 text-muted-foreground [--button-min-height:var(--form-control-min-height)] [--button-min-width:var(--form-control-min-height)] pointer-coarse:w-11"
      >
        {isVisible ? <RiEyeOffLine aria-hidden="true" /> : <RiEyeLine aria-hidden="true" />}
      </Button>
    </div>
  );
}
