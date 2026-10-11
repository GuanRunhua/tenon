import { Field } from "@base-ui/react/field";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { cn } from "#/lib/utils/class-names.util.ts";
import type { OrdinaryFilterValue } from "#/routes/_app/-types/list-search.types.ts";
import { FILTER_TEXT_MAX_LENGTH, VALUE_TYPES } from "@tenon/contracts";
import type { FilterField as FieldDefinition } from "@tenon/contracts";

import { useReferenceField } from "../../hooks/use-reference-fields.ts";
import { DateRangeFilter } from "../date-range-filter/date-range-filter.tsx";
import { ReferencePicker } from "../reference-picker/reference-picker.tsx";

type FilterFieldProps = {
  name: string;
  field: FieldDefinition;
  label: string;
  value: OrdinaryFilterValue | undefined;
  invalid?: boolean;
  onChange: (value: OrdinaryFilterValue | undefined) => void;
  onValidityChange?: (valid: boolean) => void;
  labelValue: (value: string | boolean) => string;
  horizontal?: boolean;
};

// The same typed field controls serve ordinary forms and confirmed quick popovers.
export function FilterField({
  name,
  field,
  label,
  value,
  invalid = false,
  onChange,
  onValidityChange,
  labelValue,
  horizontal = false,
}: FilterFieldProps) {
  const { t } = useTranslation(["common"]);
  const errorId = useId();
  const [numberDraft, setNumberDraft] = useState(() =>
    typeof value === "number" ? String(value) : "",
  );
  const [hasBadInput, setHasBadInput] = useState(false);
  const reference = useReferenceField(name);
  const isInvalid = invalid || hasBadInput;
  const className = cn(
    "grid min-w-0 gap-2",
    horizontal &&
      "@min-[40rem]/normal-filter:grid-cols-[auto_minmax(0,1fr)] @min-[40rem]/normal-filter:items-start @min-[40rem]/normal-filter:gap-x-3",
  );
  const labelClass = cn(
    "text-sm font-medium",
    horizontal &&
      "@min-[40rem]/normal-filter:flex @min-[40rem]/normal-filter:min-h-10 @min-[40rem]/normal-filter:items-center @min-[40rem]/normal-filter:pointer-coarse:min-h-11",
  );
  let control;
  if (field.type === VALUE_TYPES.REFERENCE) {
    // Owners offer a reference field only with its page source; without one there is no editor.
    if (!reference?.source) {
      return null;
    }
    control = (
      <ReferencePicker
        source={reference.source}
        label={label}
        value={
          Array.isArray(value)
            ? value.filter((item: unknown): item is string => typeof item === "string")
            : []
        }
        resolveOption={reference.resolveOption}
        onPick={reference.remember}
        invalid={isInvalid}
        describedBy={isInvalid ? errorId : undefined}
        onChange={(ids) => onChange(ids.length ? ids : undefined)}
      />
    );
  } else if (field.type === VALUE_TYPES.DATE_TIME) {
    const range = typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
    const from: unknown = Reflect.get(range, "from");
    const to: unknown = Reflect.get(range, "to");
    control = (
      <DateRangeFilter
        label={label}
        value={[
          typeof from === "string" ? from : undefined,
          typeof to === "string" ? to : undefined,
        ]}
        invalid={isInvalid}
        describedBy={isInvalid ? errorId : undefined}
        onValueChange={([nextFrom, nextTo]) =>
          onChange(
            nextFrom === undefined && nextTo === undefined
              ? undefined
              : {
                  ...(nextFrom === undefined ? {} : { from: nextFrom }),
                  ...(nextTo === undefined ? {} : { to: nextTo }),
                },
          )
        }
      />
    );
  } else if (field.type === VALUE_TYPES.ENUM || field.type === VALUE_TYPES.BOOLEAN) {
    const choices = field.type === VALUE_TYPES.ENUM ? field.values : [true, false];
    const items = choices.map((choice, index) => ({
      value: String(index),
      label: labelValue(choice),
    }));
    const scalarValues = value === undefined ? [] : [value];
    const selected = (Array.isArray(value) ? value : scalarValues).flatMap((item) => {
      const index = choices.findIndex((choice) => Object.is(choice, item));
      return index === -1 ? [] : [String(index)];
    });
    const trigger = (
      <SelectTrigger
        type="button"
        className="h-10 w-full pointer-coarse:h-11"
        aria-label={label}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? errorId : undefined}
      >
        <SelectValue placeholder={t("lists.all", { field: label })} />
      </SelectTrigger>
    );
    const contents = (
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    );
    control =
      field.type === VALUE_TYPES.ENUM ? (
        <Select
          multiple
          items={items}
          value={selected}
          onValueChange={(next) => {
            const values = next.flatMap((index) => {
              const item = choices[Number(index)];
              return typeof item === "string" ? [item] : [];
            });
            onChange(values.length ? values : undefined);
          }}
        >
          {trigger}
          {contents}
        </Select>
      ) : (
        <Select
          items={[{ value: "", label: t("lists.all", { field: label }) }, ...items]}
          value={selected[0] ?? ""}
          onValueChange={(next) => {
            const choice = next === null || next === "" ? undefined : choices[Number(next)];
            onChange(typeof choice === "boolean" ? choice : undefined);
          }}
        >
          {trigger}
          <SelectContent>
            <SelectItem value="">{t("lists.all", { field: label })}</SelectItem>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
  } else {
    const numeric = field.type === VALUE_TYPES.NUMBER;
    // Native badInput can expose an empty value; keep that raw control invalid rather than clearing it.
    function capture(input: HTMLInputElement) {
      if (!numeric) {
        onChange(input.value === "" ? undefined : input.value);
        return;
      }
      setNumberDraft(input.value);
      setHasBadInput(input.validity.badInput);
      onValidityChange?.(!input.validity.badInput);
      if (!input.validity.badInput) {
        onChange(input.value === "" ? undefined : Number(input.value));
      }
    }
    const textValue = typeof value === "string" ? value : "";
    control = (
      <Input
        type={numeric ? "number" : "text"}
        step={numeric ? "any" : undefined}
        maxLength={numeric ? undefined : FILTER_TEXT_MAX_LENGTH}
        className="h-10 pointer-coarse:h-11"
        value={numeric ? numberDraft : textValue}
        aria-describedby={isInvalid ? errorId : undefined}
        onInput={(event) => capture(event.currentTarget)}
        onKeyUp={numeric ? (event) => capture(event.currentTarget) : undefined}
        onBlur={numeric ? (event) => capture(event.currentTarget) : undefined}
      />
    );
  }
  return (
    <Field.Root invalid={isInvalid} className={className}>
      <Field.Label className={labelClass}>
        {label}
        {horizontal && (
          <span aria-hidden className="hidden @min-[40rem]/normal-filter:inline">
            :
          </span>
        )}
      </Field.Label>
      {control}
      {isInvalid && (
        <span id={errorId} className="text-xs text-destructive">
          {t("lists.invalidFilterValue")}
        </span>
      )}
    </Field.Root>
  );
}
