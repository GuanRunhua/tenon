import { Field } from "@base-ui/react/field";
import { useId } from "react";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

import type { SettingsControlAvailability } from "../../types/settings-controls.types.ts";
export function SettingsChoice({
  label,
  value,
  items,
  onChange,
  disabled,
  readOnly,
  reason,
}: SettingsControlAvailability & {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <FormField label={label} labelId={id} required={false} disabled={disabled}>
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
        <SelectTrigger aria-labelledby={id} className="w-full">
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
      {reason && (
        <Field.Description id={helpId} render={<p />} className="text-xs text-muted-foreground">
          {reason}
        </Field.Description>
      )}
    </FormField>
  );
}
