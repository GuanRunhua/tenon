import { useId } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

type DependencyToolSelectProps = {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
};

// Scenario tools use the existing unbound shadcn Select, outside the business form's field bindings.
export function DependencyToolSelect({ label, value, items, onChange }: DependencyToolSelectProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id}>{label}</label>
      <Select
        value={value}
        onValueChange={(next) => {
          if (typeof next === "string") {
            onChange(next);
          }
        }}
      >
        <SelectTrigger id={id} className="max-w-full">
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
