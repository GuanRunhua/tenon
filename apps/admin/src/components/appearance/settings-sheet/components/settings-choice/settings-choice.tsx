import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
import { SettingsRow } from "../settings-row/settings-row.tsx";

// Select still owns option focus and selection; row notes remain exposed with its popup closed.
export function SettingsChoice({
  label,
  value,
  items,
  onChange,
  disabled,
  readOnly,
  reason,
  reasonId,
  note,
}: SettingsControlAvailability & {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <SettingsRow label={label} note={note} reason={reason} reasonId={reasonId}>
      {({ labelId, describedBy }) => (
        <Select
          value={value}
          items={items}
          disabled={disabled}
          readOnly={readOnly}
          onValueChange={(next) => {
            if (typeof next === "string") {
              onChange(next);
            }
          }}
        >
          <SelectTrigger
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            className="settings-choice w-38 max-w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </SettingsRow>
  );
}
