import { useId } from "react";
import type { FullOption, FullOptionList, VersatileSelectorProps } from "react-querybuilder";
import { isOptionGroupArray, useValueSelector } from "react-querybuilder";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

// Adapted from RQB's shadcn registry: Base UI receives labels and only the value reaches RQB.
export function QueryBuilderSelector(props: VersatileSelectorProps & { error?: string }) {
  const errorId = useId();
  const { options, value, multiple, listsAsArrays, disabled, title, className, testID } = props;
  const { onChange, val } = useValueSelector({
    handleOnChange: (next) => props.handleOnChange(next),
    value,
    multiple,
    listsAsArrays,
  });
  const items = getSelectorItems(options);
  const contents = (
    <SelectContent>
      {(isOptionGroupArray(options) ? options : [{ label: "", options }]).map((group) => (
        <SelectGroup key={group.label}>
          {group.label && <SelectLabel>{group.label}</SelectLabel>}
          {group.options.map((item) => (
            <SelectItem key={item.name} value={item.name}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
    </SelectContent>
  );
  const trigger = (
    <SelectTrigger
      type="button"
      size="sm"
      className={className}
      aria-label={title}
      aria-invalid={props.error !== undefined}
      aria-describedby={props.error ? errorId : undefined}
      data-testid={testID}
    >
      <SelectValue />
    </SelectTrigger>
  );
  const selected: unknown = val;
  const values = Array.isArray(selected)
    ? selected.filter((item: unknown): item is string => typeof item === "string")
    : [];
  return (
    <>
      {multiple ? (
        <Select
          multiple
          items={items}
          value={values}
          onValueChange={(next) => onChange(next)}
          disabled={disabled}
        >
          {trigger}
          {contents}
        </Select>
      ) : (
        <Select
          items={items}
          value={typeof val === "string" ? val : ""}
          onValueChange={(next) => {
            if (next !== null) {
              onChange(next);
            }
          }}
          disabled={disabled}
        >
          {trigger}
          {contents}
        </Select>
      )}
      {props.error && (
        <p id={errorId} className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </>
  );
}

// Normalize the registry's grouped option union before Base UI consumes its value/label list.
function getSelectorItems(options: FullOptionList<FullOption>) {
  const flat = isOptionGroupArray(options) ? options.flatMap((group) => group.options) : options;
  return flat.map((option) => ({ value: option.name, label: option.label }));
}
