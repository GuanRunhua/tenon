import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";

import type { TenonFormAutoCompleteProps } from "../../../types/tenon-form-autocomplete.types.ts";
import type { TenonFormMember, TextFieldName } from "../../../types/tenon-form-fields.types.ts";
import { formatInputReadOnly } from "../../tenon-form-input/tenon-form-input.tsx";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormAutoComplete as AutoCompleteControl } from "../tenon-form-autocomplete.tsx";

// Binds AutoComplete to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormAutoComplete<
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
  // Autocomplete retains native free text and event details while sharing one bound Item.
  const TenonFormAutoComplete: TenonFormMember<
    Model,
    TextFieldName<Model>,
    TenonFormAutoCompleteProps
  > = ({
    items,
    loading,
    allowClear,
    placeholder,
    autoComplete,
    maxLength,
    autoFocus,
    slotProps,
    renderReadOnly,
    ...options
  }) => (
    <TenonFormItem
      {...options}
      renderReadOnly={renderReadOnly ?? (({ value }) => formatInputReadOnly(value, "text"))}
    >
      {({ field, controlProps }) => (
        <AutoCompleteControl
          key={options.name}
          field={field}
          controlProps={controlProps}
          items={items}
          loading={loading}
          allowClear={allowClear}
          placeholder={placeholder}
          autoComplete={autoComplete}
          maxLength={maxLength}
          autoFocus={autoFocus}
          slotProps={slotProps}
        />
      )}
    </TenonFormItem>
  );
  return TenonFormAutoComplete;
}
