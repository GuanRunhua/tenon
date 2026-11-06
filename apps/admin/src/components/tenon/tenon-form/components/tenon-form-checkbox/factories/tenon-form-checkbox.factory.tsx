import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import type {
  BooleanFieldName,
  TenonFormCheckboxProps,
  TenonFormMember,
} from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormCheckbox as CheckboxControl,
  formatCheckboxReadOnly,
} from "../tenon-form-checkbox.tsx";

// Binds Checkbox to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormCheckbox<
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
  const TenonFormCheckbox: TenonFormMember<
    Model,
    BooleanFieldName<Model>,
    TenonFormCheckboxProps
  > = ({ children, slotProps, renderReadOnly, ...options }) => {
    const { t } = useTranslation(["common"]);
    return (
      <TenonFormItem
        {...options}
        renderReadOnly={renderReadOnly ?? (({ value }) => formatCheckboxReadOnly(value, t))}
      >
        {({ field, controlProps }) => (
          <CheckboxControl field={field} controlProps={controlProps} slotProps={slotProps}>
            {children}
          </CheckboxControl>
        )}
      </TenonFormItem>
    );
  };
  return TenonFormCheckbox;
}
