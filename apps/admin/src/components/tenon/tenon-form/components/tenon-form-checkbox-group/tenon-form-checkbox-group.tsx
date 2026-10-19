import type { DeepValue } from "@tanstack/react-form";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { FieldLabel } from "#/components/ui/field.tsx";

import type {
  CheckboxGroupFieldName,
  TenonFormCheckboxGroupOption,
  TenonFormCheckboxGroupProps,
  TenonFormFieldBinding,
} from "../../types/tenon-form-fields.types.ts";
import { focusFormControl } from "../../utils/form-focus.util.ts";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";
import { TenonFormValueSymbol } from "../tenon-form-value-symbol/tenon-form-value-symbol.tsx";

// Options are configuration; ambiguous identity fails rather than silently dropping a choice.
export function checkCheckboxGroupOptions<Value>(
  options: readonly TenonFormCheckboxGroupOption<Value>[],
) {
  const seen = new Set<Value>();
  for (const option of options) {
    if (
      (typeof option.value !== "string" &&
        typeof option.value !== "number" &&
        typeof option.value !== "boolean") ||
      (typeof option.value === "number" && !Number.isFinite(option.value))
    ) {
      throw new Error("Checkbox group options need finite primitive values");
    }
    if (seen.has(option.value)) {
      throw new Error("Checkbox group options repeat a value");
    }
    seen.add(option.value);
  }
}

// Bounds describe stored distinct values, independently of the currently supplied options.
export function checkCheckboxGroupBounds(minimum?: number, maximum?: number) {
  for (const bound of [minimum, maximum]) {
    if (bound !== undefined && (!Number.isFinite(bound) || !Number.isInteger(bound) || bound < 0)) {
      throw new Error("Checkbox group bounds need finite nonnegative integers");
    }
  }
  if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
    throw new Error("Checkbox group minimum exceeds maximum");
  }
}

// Absence is an empty view only; native mount/reset never normalize the canonical value.
function readValues(value: unknown): unknown[] {
  return Array.isArray(value) ? [...value] : [];
}

// Count only distinct stored values, including retained disabled and unmatched entries.
export function getCheckboxCountFailure(
  value: unknown,
  minimum: number | undefined,
  maximum: number | undefined,
  translate: TFunction<["common"]>,
) {
  const count = new Set(readValues(value)).size;
  if (minimum !== undefined && count < minimum) {
    return translate("form.checkboxGroup.minimum", { count: minimum });
  }
  if (maximum !== undefined && count > maximum) {
    return translate("form.checkboxGroup.maximum", { count: maximum });
  }
  return undefined;
}

// Empty strings and boolean false must remain visible in retained legacy data.
function formatRawValue(value: unknown) {
  return value === "" ? '""' : String(value);
}

// Read-only display preserves original labels and first-occurrence order without editing data.
export function formatCheckboxGroupReadOnly<Value>(
  value: unknown,
  options: readonly TenonFormCheckboxGroupOption<Value>[],
  translate: TFunction<["common"]>,
): ReactNode {
  const values = readValues(value);
  const distinct = [...new Set(values)];
  if (!distinct.length) {
    return <TenonFormValueSymbol type="empty" />;
  }
  return (
    <div className="grid min-w-0 gap-1 wrap-anywhere" data-readonly-values="">
      {distinct.map((entry) => {
        const option = options.find((option) => option.value === entry);
        return (
          <div key={`${typeof entry}:${String(entry)}`}>
            {option
              ? option.label
              : translate("form.unmatchedSelection", { value: formatRawValue(entry) })}
          </div>
        );
      })}
      {distinct.length !== values.length && (
        <p data-duplicates="" className="text-sm text-muted-foreground">
          {translate("form.checkboxGroup.duplicates")}
        </p>
      )}
    </div>
  );
}

// Exact writable-array eligibility proves that complete primitive arrays fit the selected model leaf.
function isGroupValue<Model, Name extends CheckboxGroupFieldName<Model>>(
  value: unknown,
): value is DeepValue<Model, Name> {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean",
    )
  );
}

// One native field owns the complete array; individual Checkbox primitives retain native keyboard behavior.
export function TenonFormCheckboxGroup<Model, Name extends CheckboxGroupFieldName<Model>>({
  field,
  controlProps,
  options,
  allowClear = false,
  showSelectAll = false,
  maxSelected,
  orientation = "vertical",
}: TenonFormCheckboxGroupProps<Model, Name> & {
  field: TenonFormFieldBinding<Model, Name> & {
    store: { get: () => { value: DeepValue<Model, Name> } };
  };
  controlProps: TenonControlAssociations;
}) {
  const { t } = useTranslation(["common"]);
  const values = readValues(field.store.get().value);
  const distinct = new Set(values);
  // Configured enabled scope must never shrink when quota temporarily disables unchecked controls.
  const enabled = options.filter((option) => !option.disabled);
  const matched = enabled.filter((option) => distinct.has(option.value)).length;
  const isAllSelected = enabled.length > 0 && matched === enabled.length;
  const isMixed = matched > 0 && !isAllSelected;
  const proposed = [
    ...values,
    ...enabled.filter((option) => !distinct.has(option.value)).map((option) => option.value),
  ];
  const isBulkOverLimit = maxSelected !== undefined && new Set(proposed).size > maxSelected;
  const isAtLimit = maxSelected !== undefined && distinct.size >= maxSelected;
  // A read-only group, such as one held by a workflow lock, keeps its controls enabled and refuses
  // their writes; only a disabled group presents them disabled.
  const isBlocked = controlProps.disabled || controlProps.readOnly;
  const unmatched = [...distinct].filter(
    (entry) => !options.some((option) => option.value === entry),
  );
  const statusId = `${controlProps.id}-status`;
  const describedBy = [controlProps["aria-describedby"], statusId].filter(Boolean).join(" ");
  // Every accepted operation performs one complete update; blocked bulk operations never partially apply.
  function commit(next: unknown[]) {
    if (!isBlocked && isGroupValue<Model, Name>(next)) {
      field.handleChange(next);
    }
  }
  return (
    <div
      className="min-w-0"
      onBlur={(event) => {
        const composite = event.currentTarget;
        if (!composite.contains(event.relatedTarget)) {
          // A Clear action can become disabled before its internal focus recovery completes.
          queueMicrotask(() => {
            if (
              composite.isConnected &&
              !composite.contains(composite.ownerDocument.activeElement)
            ) {
              field.handleBlur();
            }
          });
        }
      }}
    >
      <div
        id={controlProps.id}
        role="group"
        data-form-composite=""
        tabIndex={-1}
        className="tenon-form-checkbox-group grid min-w-0 gap-2"
        aria-labelledby={controlProps["aria-labelledby"]}
        aria-describedby={describedBy}
        data-form-invalid={controlProps["aria-invalid"]}
        data-orientation={orientation}
      >
        {(showSelectAll || allowClear) && (
          <div data-actions="" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            {showSelectAll && (
              <div className="tenon-form-choice">
                <Checkbox
                  id={`${controlProps.id}-all`}
                  data-action=""
                  checked={isAllSelected}
                  indeterminate={isMixed}
                  aria-labelledby={`${controlProps.id}-all-label`}
                  disabled={
                    controlProps.disabled || !enabled.length || (!isAllSelected && isBulkOverLimit)
                  }
                  readOnly={controlProps.readOnly}
                  aria-describedby={describedBy}
                  onCheckedChange={() => {
                    const currentValues = readValues(field.store.get().value);
                    const currentDistinct = new Set(currentValues);
                    const isCurrentAllSelected =
                      enabled.length > 0 &&
                      enabled.every((option) => currentDistinct.has(option.value));
                    if (isCurrentAllSelected) {
                      commit(
                        currentValues.filter(
                          (entry) => !enabled.some((option) => option.value === entry),
                        ),
                      );
                      return;
                    }
                    const next = [
                      ...currentValues,
                      ...enabled
                        .filter((option) => !currentDistinct.has(option.value))
                        .map((option) => option.value),
                    ];
                    if (
                      (maxSelected !== undefined && new Set(next).size > maxSelected) ||
                      next.length === currentValues.length
                    ) {
                      return;
                    }
                    commit(next);
                  }}
                />
                <FieldLabel
                  id={`${controlProps.id}-all-label`}
                  htmlFor={`${controlProps.id}-all`}
                  className="font-normal text-foreground"
                >
                  {t("form.checkboxGroup.selectAll")}
                </FieldLabel>
              </div>
            )}
            {allowClear && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-action=""
                disabled={controlProps.disabled || values.length === 0}
                aria-label={t("form.clearSelection")}
                onClick={(event) => {
                  const button = event.currentTarget;
                  const wasFocused = button.ownerDocument.activeElement === button;
                  const group = button.closest<HTMLElement>("[data-form-composite]");
                  if (readValues(field.store.get().value).length === 0) {
                    return;
                  }
                  commit([]);
                  queueMicrotask(() => {
                    if (wasFocused && button.disabled) {
                      if (group) {
                        focusFormControl(group);
                      }
                    }
                  });
                }}
              >
                {t("form.clear")}
              </Button>
            )}
          </div>
        )}
        <div
          data-options=""
          className={
            orientation === "vertical"
              ? "grid min-w-0 gap-2"
              : "flex min-w-0 flex-wrap gap-x-6 gap-y-2"
          }
        >
          {options.map((option, index) => (
            <div
              key={`${typeof option.value}:${String(option.value)}`}
              className="tenon-form-choice max-w-full min-w-0"
            >
              <Checkbox
                id={`${controlProps.id}-${index}`}
                data-option=""
                name={controlProps.name}
                aria-labelledby={`${controlProps.id}-${index}-label`}
                aria-describedby={describedBy}
                aria-invalid={controlProps["aria-invalid"]}
                aria-required={controlProps["aria-required"]}
                disabled={
                  controlProps.disabled ||
                  option.disabled ||
                  (!distinct.has(option.value) && isAtLimit)
                }
                readOnly={controlProps.readOnly}
                checked={distinct.has(option.value)}
                onCheckedChange={(checked) => {
                  const currentValues = readValues(field.store.get().value);
                  const currentDistinct = new Set(currentValues);
                  if (
                    isBlocked ||
                    option.disabled ||
                    checked === currentDistinct.has(option.value) ||
                    (checked && maxSelected !== undefined && currentDistinct.size >= maxSelected)
                  ) {
                    return;
                  }
                  commit(
                    checked
                      ? [...currentValues, option.value]
                      : currentValues.filter((entry) => entry !== option.value),
                  );
                }}
              />
              <FieldLabel
                id={`${controlProps.id}-${index}-label`}
                htmlFor={`${controlProps.id}-${index}`}
                className="min-w-0 font-normal wrap-anywhere text-foreground"
              >
                {option.label}
              </FieldLabel>
            </div>
          ))}
        </div>
        <div
          id={statusId}
          data-status=""
          className="grid gap-1 text-sm wrap-anywhere text-muted-foreground"
        >
          {!options.length && <p>{t("form.checkboxGroup.noOptions")}</p>}
          {unmatched.length > 0 && (
            <p data-unmatched="">
              {t("form.checkboxGroup.unmatched", {
                values: unmatched.map(formatRawValue).join(", "),
              })}
            </p>
          )}
          {distinct.size !== values.length && (
            <p data-duplicates="">{t("form.checkboxGroup.duplicates")}</p>
          )}
          {isAtLimit && (
            <p>
              {maxSelected === 0
                ? t("form.checkboxGroup.zeroLimit")
                : t("form.checkboxGroup.limit", { count: maxSelected })}
            </p>
          )}
          {showSelectAll && !isAllSelected && isBulkOverLimit && maxSelected !== 0 && (
            <p>{t("form.checkboxGroup.bulkLimit")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
