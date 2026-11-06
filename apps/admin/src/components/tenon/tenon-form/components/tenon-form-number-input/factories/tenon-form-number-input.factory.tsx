import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import type {
  NumberReadOnlyMode,
  ReadOnlyNumberFieldName,
  TenonFormFieldOptions,
  TenonFormNumberInputProps,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormNumberInput as NumberInputControl,
  formatNumberInputReadOnly,
} from "../tenon-form-number-input.tsx";

// Binds NumberInput to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormNumberInput<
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
  // NumberInput takes a number leaf; one it cannot write, such as a non-nullable or literal
  // number, only with a literal readOnly. The field's submit check fails while the visible text
  // is an unfinished draft, ahead of the page's own submit validator.
  function TenonFormNumberInput<
    const Name extends ReadOnlyNumberFieldName<Model>,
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
      TenonFormNumberInputProps &
      NumberReadOnlyMode<Model, Name>,
  ) {
    const { t } = useTranslation(["common"]);
    const {
      decimalScale,
      fixedDecimalScale,
      thousandSeparator,
      prefix,
      suffix,
      allowNegative,
      placeholder,
      autoFocus,
      preserveDraftOnBlur,
      slotProps,
      renderReadOnly,
      validators,
      ...options
    } = props;
    // Both displays use the slot's numeric format options, without passing input props to text.
    const format = {
      decimalScale,
      fixedDecimalScale,
      thousandSeparator,
      prefix,
      suffix,
      allowNegative,
      decimalSeparator: slotProps?.control?.decimalSeparator,
      thousandsGroupStyle: slotProps?.control?.thousandsGroupStyle,
    };
    const incompleteMessage = t("form.incompleteNumber");
    const validity = useFieldValidity(form, options.name, {
      kind: "numberDraft",
      message: incompleteMessage,
    });
    return (
      <TenonFormItem
        {...options}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatNumberInputReadOnly(value, format))}
      >
        {({ field, controlProps }) => (
          <NumberInputControl
            field={field}
            controlProps={controlProps}
            {...format}
            placeholder={placeholder}
            autoFocus={autoFocus}
            preserveDraftOnBlur={preserveDraftOnBlur}
            slotProps={slotProps}
            incompleteMessage={incompleteMessage}
            validity={validity}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormNumberInput;
}
