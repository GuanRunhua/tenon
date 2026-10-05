import { Field } from "@base-ui/react/field";
import { RiEyeLine, RiEyeOffLine } from "@remixicon/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Input } from "#/components/ui/input.tsx";

type PasswordFieldProps = {
  label: string;
  value: string;
  isVisible?: boolean;
  onVisibilityChange?: (value: boolean) => void;
  onValueChange: (value: string) => void;
  onBlur: () => void;
  autoComplete: "current-password" | "new-password";
  enterKeyHint: "next" | "go";
  error?: string;
  disabled: boolean;
  description?: ReactNode;
};

export function PasswordField({
  label,
  value,
  onValueChange,
  onBlur,
  autoComplete,
  enterKeyHint,
  error,
  disabled,
  description,
  isVisible: controlledVisible,
  onVisibilityChange,
}: PasswordFieldProps) {
  const { t } = useTranslation();
  const [localVisible, setLocalVisible] = useState(false);
  const isVisible = controlledVisible ?? localVisible;
  return (
    <Field.Root invalid={error !== undefined} disabled={disabled} className="grid gap-2">
      <Field.Label className="text-sm font-medium">{label}</Field.Label>
      <div className="relative">
        <Input
          type={isVisible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={enterKeyHint}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onBlur={onBlur}
          className="h-10 pr-11 pointer-coarse:h-11 pointer-coarse:pr-12"
        />
        <Button
          type="button"
          variant="ghost"
          aria-label={t(isVisible ? "fields.hidePassword" : "fields.showPassword")}
          aria-pressed={isVisible}
          disabled={disabled}
          onClick={() => (onVisibilityChange ?? setLocalVisible)(!isVisible)}
          className="absolute top-0 right-0 h-full w-10 rounded-l-none px-0 text-muted-foreground pointer-coarse:w-11"
        >
          {isVisible ? <RiEyeOffLine aria-hidden="true" /> : <RiEyeLine aria-hidden="true" />}
        </Button>
      </div>
      {description && (
        <Field.Description render={<div />} className="text-sm text-muted-foreground">
          {description}
        </Field.Description>
      )}
      {error && (
        <Field.Error match className="text-sm text-destructive">
          {error}
        </Field.Error>
      )}
    </Field.Root>
  );
}
