import { useTranslation } from "react-i18next";
import type { FullOption, FullOptionList, VersatileSelectorProps } from "react-querybuilder";
import { isOptionGroupArray, useValueSelector } from "react-querybuilder";

import { FormField } from "#/components/form/form-field/form-field.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";

// Adapted from RQB's shadcn registry: Base UI receives labels and only the value reaches RQB.
export function QueryBuilderSelector(props: VersatileSelectorProps & { error?: string }) {
  const { t } = useTranslation(["common"]);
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
      {items.map((item) => (
        <SelectItem key={item.value} value={item.value}>
          {item.label}
        </SelectItem>
      ))}
    </SelectContent>
  );
  const trigger = (
    <SelectTrigger
      type="button"
      className={`${className} h-10 min-w-36 pointer-coarse:h-11`}
      aria-label={title}
      data-testid={testID}
    >
      <SelectValue />
    </SelectTrigger>
  );
  if (multiple) {
    const selected: unknown = val;
    const values = Array.isArray(selected)
      ? selected.filter((item: unknown): item is string => typeof item === "string")
      : [];
    return (
      <FormField
        label={title ?? t("lists.field")}
        required
        invalid={props.error !== undefined}
        error={props.error}
      >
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
      </FormField>
    );
  }
  return (
    <FormField
      label={title ?? t("lists.field")}
      required
      invalid={props.error !== undefined}
      error={props.error}
    >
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
    </FormField>
  );
}

// Normalize the registry's grouped option union before Base UI consumes its value/label list.
function getSelectorItems(options: FullOptionList<FullOption>) {
  const flat = isOptionGroupArray(options) ? options.flatMap((group) => group.options) : options;
  return flat.map((option) => ({ value: option.name, label: option.label }));
}
