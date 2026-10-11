import { Field } from "@base-ui/react/field";
import { useId } from "react";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import { Switch } from "#/components/ui/switch.tsx";

import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
export function SettingsToggle({
  label,
  checked,
  onChange,
  disabled,
  readOnly,
  reason,
}: SettingsControlAvailability & {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <FormField label={label} labelId={id} required={false} disabled={disabled}>
      <Switch
        nativeButton
        render={<button type="button" aria-labelledby={id} />}
        checked={checked}
        disabled={disabled}
        readOnly={readOnly}
        className="settings-switch"
        onCheckedChange={onChange}
      />
      {reason && (
        <Field.Description id={helpId} render={<p />} className="text-xs text-muted-foreground">
          {reason}
        </Field.Description>
      )}
    </FormField>
  );
}
