import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useMemo } from "react";

import { createTenonFormAutoComplete } from "../components/tenon-form-autocomplete/factories/tenon-form-autocomplete.factory.tsx";
import { createTenonFormCascader } from "../components/tenon-form-cascader/factories/tenon-form-cascader.factory.tsx";
import { createTenonFormCheckboxGroup } from "../components/tenon-form-checkbox-group/factories/tenon-form-checkbox-group.factory.tsx";
import { createTenonFormCheckbox } from "../components/tenon-form-checkbox/factories/tenon-form-checkbox.factory.tsx";
import { createTenonFormDateMembers } from "../components/tenon-form-date-picker/factories/tenon-form-date-picker.factory.tsx";
import { createTenonFormDependency } from "../components/tenon-form-dependency/tenon-form-dependency.tsx";
import { createTenonFormInput } from "../components/tenon-form-input/factories/tenon-form-input.factory.tsx";
import { createTenonFormItem } from "../components/tenon-form-item/tenon-form-item.tsx";
import { createTenonFormList } from "../components/tenon-form-list/tenon-form-list.tsx";
import { createTenonFormNumberInput } from "../components/tenon-form-number-input/factories/tenon-form-number-input.factory.tsx";
import { createTenonFormRadioGroup } from "../components/tenon-form-radio-group/factories/tenon-form-radio-group.factory.tsx";
import { createTenonFormSelect } from "../components/tenon-form-select/factories/tenon-form-select.factory.tsx";
import { createTenonFormSlider } from "../components/tenon-form-slider/factories/tenon-form-slider.factory.tsx";
import { createTenonFormSubmit } from "../components/tenon-form-submit/factories/tenon-form-submit.factory.tsx";
import { createTenonFormSwitch } from "../components/tenon-form-switch/factories/tenon-form-switch.factory.tsx";
import { createTenonFormTagInput } from "../components/tenon-form-tag-input/factories/tenon-form-tag-input.factory.tsx";
import { createTenonFormTextarea } from "../components/tenon-form-textarea/factories/tenon-form-textarea.factory.tsx";
import { createTenonFormTimePicker } from "../components/tenon-form-time-picker/factories/tenon-form-time-picker.factory.tsx";
import { createTenonFormTreeSelect } from "../components/tenon-form-tree-select/factories/tenon-form-tree-select.factory.tsx";
import { createTenonFormUpload } from "../components/tenon-form-upload/factories/tenon-form-upload.factory.tsx";

// Keep component identity tied to the native instance, never to appearance or caller render state.
export function useTenonFormFields<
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
) {
  return useMemo(() => {
    const { Item, PublicItem } = createTenonFormItem(form);
    // Each member registers through the Item, renders its control adapter with the native binding
    // and supplies the default read-only display unless the page replaces it. Top-level control
    // attributes travel to the adapter as one group, which forwards them unchanged.
    const { TenonFormDatePicker, TenonFormDateRangePicker } = createTenonFormDateMembers(
      form,
      Item,
    );
    return {
      TenonFormCascader: createTenonFormCascader(form, Item),
      TenonFormUpload: createTenonFormUpload(form, Item),
      TenonFormCheckboxGroup: createTenonFormCheckboxGroup(form, Item),
      TenonFormRadioGroup: createTenonFormRadioGroup(form, Item),
      TenonFormTagInput: createTenonFormTagInput(form, Item),
      TenonFormTreeSelect: createTenonFormTreeSelect(form, Item),
      TenonFormDependency: createTenonFormDependency(form),
      TenonFormList: createTenonFormList(form),
      TenonFormItem: PublicItem,
      TenonFormInput: createTenonFormInput(form, Item),
      TenonFormAutoComplete: createTenonFormAutoComplete(form, Item),
      TenonFormTextarea: createTenonFormTextarea(form, Item),
      TenonFormCheckbox: createTenonFormCheckbox(form, Item),
      TenonFormSwitch: createTenonFormSwitch(form, Item),
      TenonFormSelect: createTenonFormSelect(form, Item),
      TenonFormNumberInput: createTenonFormNumberInput(form, Item),
      TenonFormTimePicker: createTenonFormTimePicker(form, Item),
      TenonFormSlider: createTenonFormSlider(form, Item),
      TenonFormDatePicker,
      TenonFormDateRangePicker,
      TenonFormSubmit: createTenonFormSubmit(form),
    };
  }, [form]);
}
