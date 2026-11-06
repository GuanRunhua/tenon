import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  TenonFormTimePickerProps,
  TimeFieldName,
  TimeClearMode,
} from "../../../types/tenon-form-time.types.ts";
import { getTimeValueIssue, resolveTimeBounds } from "../../../utils/time-value.util.ts";
import type { TimeIssue } from "../../../utils/time-value.util.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormValueSymbol } from "../../tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import { TenonFormTimePicker as TimeControl } from "../tenon-form-time-picker.tsx";

// Binds TimePicker to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormTimePicker<
  Model,
  FormOnMount extends undefined | FormValidateOrFn<Model>,
  FormOnChange extends undefined | FormValidateOrFn<Model>,
  FormOnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnBlur extends undefined | FormValidateOrFn<Model>,
  FormOnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnSubmit extends undefined | FormValidateOrFn<Model>,
  FormOnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnDynamic extends undefined | FormValidateOrFn<Model>,
  FormOnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  FormOnServer extends undefined | FormAsyncValidateOrFn<Model>,
  SubmitMeta,
>(
  form: ReactFormExtendedApi<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
  TenonFormItem: TenonFormItemComponent<
    Model,
    FormOnMount,
    FormOnChange,
    FormOnChangeAsync,
    FormOnBlur,
    FormOnBlurAsync,
    FormOnSubmit,
    FormOnSubmitAsync,
    FormOnDynamic,
    FormOnDynamicAsync,
    FormOnServer,
    SubmitMeta
  >,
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
          <TimeControl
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
        )}
      </TenonFormItem>
    );
  }
  return TenonFormTimePicker;
}
