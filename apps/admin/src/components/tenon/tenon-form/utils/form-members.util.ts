import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";

import type { useTenonFormFields } from "../hooks/use-tenon-form-fields.tsx";

// Lists the bound members under the short names a form created by useTenonForm carries. Each value
// is the hook's own function, so a member keeps the identity the hook keys on its form instance.
export function buildFormMembers<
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
  fields: ReturnType<
    typeof useTenonFormFields<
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
    >
  >,
) {
  return {
    Item: fields.TenonFormItem,
    Input: fields.TenonFormInput,
    AutoComplete: fields.TenonFormAutoComplete,
    Textarea: fields.TenonFormTextarea,
    Checkbox: fields.TenonFormCheckbox,
    Switch: fields.TenonFormSwitch,
    Select: fields.TenonFormSelect,
    NumberInput: fields.TenonFormNumberInput,
    TimePicker: fields.TenonFormTimePicker,
    Slider: fields.TenonFormSlider,
    DatePicker: fields.TenonFormDatePicker,
    DateRangePicker: fields.TenonFormDateRangePicker,
    Cascader: fields.TenonFormCascader,
    Upload: fields.TenonFormUpload,
    CheckboxGroup: fields.TenonFormCheckboxGroup,
    RadioGroup: fields.TenonFormRadioGroup,
    TagInput: fields.TenonFormTagInput,
    TreeSelect: fields.TenonFormTreeSelect,
    Dependency: fields.TenonFormDependency,
    List: fields.TenonFormList,
    Submit: fields.TenonFormSubmit,
  };
}
