import { Switch } from "#/components/ui/switch.tsx";

import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";

// Keep the existing Switch/save boundary while the row owns its label and descriptions.
export function SettingsToggle({
  label,
  checked,
  onChange,
  disabled,
  readOnly,
  reason,
  reasonId,
  note,
}: SettingsControlAvailability & {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <SettingsRow label={label} note={note} reason={reason} reasonId={reasonId}>
      {({ labelId, describedBy }) => (
        <Switch
          nativeButton
          render={<button type="button" aria-labelledby={labelId} aria-describedby={describedBy} />}
          checked={checked}
          disabled={disabled}
          readOnly={readOnly}
          className="settings-switch"
          onCheckedChange={onChange}
        />
      )}
    </SettingsRow>
  );
}
