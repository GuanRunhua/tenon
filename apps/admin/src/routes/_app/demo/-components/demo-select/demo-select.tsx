import { useId } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

type DemoSelectProps<Value extends string> = {
  label: string;
  value: Value;
  items: readonly { value: Value; label: string }[];
  disabled?: boolean;
  onChange: (value: Value) => void;
};

// A labelled Demo tool; the closed trigger shows the translated choice, never the internal value.
export function DemoSelect<Value extends string>({
  label,
  value,
  items,
  disabled = false,
  onChange,
}: DemoSelectProps<Value>) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          const item = items.find((candidate) => candidate.value === next);
          if (item) {
            onChange(item.value);
          }
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue>{items.find((item) => item.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
