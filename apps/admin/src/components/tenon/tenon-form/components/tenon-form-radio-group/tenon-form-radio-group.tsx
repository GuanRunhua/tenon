import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { DeepValue } from "@tanstack/react-form";
import { cn } from "cn";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SegmentItem } from "#/components/form/segment/components/segment-item/segment-item.tsx";
import { Segment } from "#/components/form/segment/segment.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldLabel } from "#/components/ui/field.tsx";
import { RadioGroupItem } from "#/components/ui/radio-group.tsx";

import type {
  RadioFieldName,
  TenonFormFieldBinding,
  TenonFormRadioGroupOption,
  TenonFormRadioGroupProps,
} from "../../types/tenon-form-fields.types.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// The public nullable-clear contract and offered options prove an exact, writable model value.
function isRadioFieldValue<Model, Name extends RadioFieldName<Model>>(
  value: unknown,
  options: TenonFormRadioGroupProps<Model, Name>["options"],
  allowClear: TenonFormRadioGroupProps<Model, Name>["allowClear"],
): value is DeepValue<Model, Name> {
  return value === null ? allowClear === true : options.some((option) => option.value === value);
}

// Set preserves primitive type identity while rejecting duplicate values, including +/-0.
export function checkRadioOptions<Value>(options: readonly TenonFormRadioGroupOption<Value>[]) {
  const seen = new Set<Value>();
  for (const option of options) {
    if (
      (typeof option.value === "number" && !Number.isFinite(option.value)) ||
      (typeof option.value !== "string" &&
        typeof option.value !== "number" &&
        typeof option.value !== "boolean")
    ) {
      throw new Error("Radio options need finite primitive values");
    }
    if (seen.has(option.value)) {
      throw new Error("Radio options repeat a value");
    }
    seen.add(option.value);
  }
}

// Unmatched falsy values remain visible; only null and undefined mean no selection.
export function formatRadioReadOnly<Value>(
  value: unknown,
  options: readonly TenonFormRadioGroupOption<Value>[],
  translate: TFunction<["common"]>,
): ReactNode {
  if (value === null || value === undefined) {
    return <TenonFormValueSymbol type="empty" />;
  }
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    throw new Error("Radio field values must be primitives");
  }
  const match = options.find((option) => option.value === value);
  return match ? (
    match.label
  ) : (
    <span>
      {translate("form.unmatchedSelection", { value: value === "" ? '""' : String(value) })}
    </span>
  );
}

// Native radio state owns selection; Segment changes only its surface and indicator.
export function TenonFormRadioGroup<Model, Name extends RadioFieldName<Model>>({
  field,
  controlProps,
  options,
  allowClear,
  optionStyle = "radio",
  slotProps,
}: TenonFormRadioGroupProps<Model, Name> & {
  field: TenonFormFieldBinding<Model, Name>;
  controlProps: TenonControlAssociations;
}) {
  const { t } = useTranslation(["common"]);
  const control = slotProps?.control;
  const isSegment = optionStyle === "segment";
  const isUnmatched =
    field.state.value !== null &&
    field.state.value !== undefined &&
    !options.some((option) => option.value === field.state.value);
  const labelTarget = Math.max(
    0,
    options.findIndex((option) => !option.disabled),
  );
  const unmatchedId = `${controlProps.id}-unmatched`;
  const describedBy =
    [controlProps["aria-describedby"], isUnmatched ? unmatchedId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  const itemAssociations = {
    "aria-invalid": controlProps["aria-invalid"],
    "aria-describedby": describedBy,
    "aria-required": controlProps["aria-required"],
  };
  return (
    <div
      className="tenon-form-radio grid min-w-0 gap-2"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          field.handleBlur();
        }
      }}
    >
      <div className="flex min-w-0 items-start gap-2">
        <RadioGroup<DeepValue<Model, Name> | null>
          {...control}
          {...controlProps}
          id={`${controlProps.id}-group`}
          aria-describedby={describedBy}
          render={isSegment ? <Segment /> : undefined}
          className={(state) =>
            cn(
              isSegment
                ? "tenon-form-radio-segment w-fit max-w-full min-w-0 flex-[0_1_auto] scroll-px-1 overflow-x-auto overflow-y-hidden"
                : "grid min-w-0 flex-1 gap-2",
              typeof control?.className === "function"
                ? control.className(state)
                : control?.className,
            )
          }
          value={field.state.value ?? null}
          defaultValue={undefined}
          onValueChange={(value, details) => {
            if (!isRadioFieldValue<Model, Name>(value, options, allowClear)) {
              return;
            }
            control?.onValueChange?.(value, details);
            if (!details.isCanceled) {
              field.handleChange(value);
            }
          }}
          onBlur={(event) => control?.onBlur?.(event)}
        >
          {options.map((option, index) => {
            const id = index === labelTarget ? controlProps.id : `${controlProps.id}-${index}`;
            const key = `${typeof option.value}:${String(option.value)}`;
            return isSegment ? (
              <Radio.Root
                key={key}
                id={id}
                value={option.value}
                disabled={option.disabled}
                nativeButton
                {...itemAssociations}
                aria-labelledby={`${id}-option-label`}
                onFocus={(event) =>
                  event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })
                }
                render={(props, state) => (
                  <SegmentItem
                    {...props}
                    selected={state.checked}
                    // Form Segment items follow the Form size; Settings keeps the shared 34px items.
                    className="h-[calc(var(--form-control-height)-0.5rem)] flex-none px-3 text-sm"
                  />
                )}
              >
                <span id={`${id}-option-label`} className="inline-flex items-center gap-[inherit]">
                  {option.label}
                </span>
              </Radio.Root>
            ) : (
              <div key={key} className="tenon-form-choice">
                <RadioGroupItem
                  id={id}
                  value={option.value}
                  disabled={option.disabled}
                  {...itemAssociations}
                />
                <FieldLabel
                  id={`${id}-option-label`}
                  htmlFor={id}
                  className="min-w-0 font-normal text-foreground"
                >
                  {option.label}
                </FieldLabel>
              </div>
            );
          })}
        </RadioGroup>
        {allowClear && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-(--form-control-height) pointer-coarse:min-h-[max(44px,2.75rem)]!"
            disabled={controlProps.disabled}
            aria-label={t("form.clearSelection")}
            onClick={(event) => {
              if (controlProps.readOnly || controlProps.disabled) {
                return;
              }
              const empty: unknown = null;
              if (isRadioFieldValue<Model, Name>(empty, options, allowClear)) {
                field.handleChange(empty);
              }
              // Keep the separate action mounted so clearing retains a reachable focus target.
              event.currentTarget.focus();
            }}
          >
            {t("form.clear")}
          </Button>
        )}
      </div>
      {isUnmatched && (
        <p id={unmatchedId} data-unmatched="" className="text-sm text-muted-foreground">
          {t("form.unmatchedSelection", {
            value: field.state.value === "" ? '""' : String(field.state.value),
          })}
        </p>
      )}
    </div>
  );
}
