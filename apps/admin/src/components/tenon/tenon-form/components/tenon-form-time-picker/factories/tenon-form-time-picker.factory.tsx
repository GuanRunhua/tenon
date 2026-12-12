import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
} from "@tanstack/react-form";
import { use, useCallback } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  TenonFormTimePickerProps,
  TimeFieldName,
  TimeClearMode,
} from "../../../types/tenon-form-time.types.ts";
import { getTimeValueIssue, resolveTimeBounds } from "../../../utils/time-value.util.ts";
import type { TimeIssue } from "../../../utils/time-value.util.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormValueSymbol } from "../../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import type { TenonFormTimePicker } from "../tenon-form-time-picker.tsx";

const timePickerModuleLoader = createLazyModuleLoader(
  () => import("../tenon-form-time-picker.tsx"),
);

function LazyTimeControl<Model, Name extends DeepKeys<Model> & TimeFieldName<Model>>(
  props: ComponentProps<typeof TenonFormTimePicker<Model, Name>>,
) {
  const { TenonFormTimePicker: Control } = use(timePickerModuleLoader.load());
  return <Control {...props} />;
}

// Binds TimePicker to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTimePicker<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
) {
  // Clock members reuse the native temporal validation slots without a second field.
  function TenonFormTimePicker<
    const Name extends DeepKeys<Model> & TimeFieldName<Model>,
    OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  >(
    props: TenonFormFieldOptions<
      Model,
      Name,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync
    > &
      TimeClearMode<Model, Name> &
      TenonFormTimePickerProps,
  ) {
    const { t } = useTranslation(["common"]);
    const {
      precision = "minute",
      min,
      max,
      allowClear = false,
      placeholder,
      autoFocus,
      slotProps,
      openOnFocus,
      open,
      defaultOpen,
      onOpenChange,
      renderReadOnly,
      validators,
      ...options
    } = props;
    const bounds = resolveTimeBounds(min, max, precision);
    const getMessage = useCallback(
      (issue: TimeIssue) =>
        t(`form.time.${issue}`, { example: precision === "second" ? "09:30:00" : "09:30" }),
      [t, precision],
    );
    const validity = useFieldValidity(form, options.name, {
      kind: "temporal",
      checkValue: (value) => {
        const issue = getTimeValueIssue(value, precision, bounds);
        return issue ? getMessage(issue) : undefined;
      },
      draftOnEdit: true,
    });
    return (
      <TenonFormItem
        {...options}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={
          renderReadOnly ??
          (({ value }) => {
            if (value === null || value === undefined) {
              return <TenonFormValueSymbol type="empty" />;
            }
            return typeof value === "string" ? value : getMessage("invalid");
          })
        }
      >
        {({ field, controlProps }) => (
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={timePickerModuleLoader.reset}
          >
            <LazyTimeControl
              key={options.name}
              field={field}
              controlProps={controlProps}
              precision={precision}
              bounds={bounds}
              getMessage={getMessage}
              allowClear={allowClear}
              placeholder={placeholder}
              autoFocus={autoFocus}
              slotProps={slotProps}
              openOnFocus={openOnFocus}
              open={open}
              defaultOpen={defaultOpen}
              onOpenChange={onOpenChange}
              validity={validity}
            />
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTimePicker;
}
