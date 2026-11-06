import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import type { QueryKey } from "@tanstack/react-query";
import { useState } from "react";

import type {
  MultipleSelectFieldName,
  SelectFieldName,
  SelectOptionValue,
  TenonFormFieldOptions,
  TenonFormSelectOption,
  TenonFormSelectProps,
} from "../../../types/tenon-form-fields.types.ts";
import { hasContent } from "../../../utils/react-node.util.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { SelectReadOnly } from "../components/select-read-only/select-read-only.tsx";
import { TenonFormSelect as SelectControl } from "../tenon-form-select.tsx";
import type { SelectKnownOptions } from "../types/tenon-form-select.types.ts";
import { resolveSelectMode } from "../utils/select-mode.util.ts";
import { checkStaticOptions, readSelectedValues } from "../utils/select-option.util.ts";

// Binds Select to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormSelect<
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
  // Select takes a single or multiple name, typed options or an async source, and keeps the
  // names it has seen for selected values across searches and read-only switches. Its option type
  // comes from `options` or the source's `transform`; `const` keeps inline option values literal,
  // so a literal-union field's options can add fields too, which then read as literals.
  function TenonFormSelect<
    const Name extends SelectFieldName<Model> | MultipleSelectFieldName<Model>,
    const Option extends TenonFormSelectOption<SelectOptionValue<Model, Name>>,
    PageParam,
    QueryFnData,
    QueryError,
    QueryData,
    QueryKeyType extends QueryKey,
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
      TenonFormSelectProps<
        Model,
        Name,
        Option,
        PageParam,
        QueryFnData,
        QueryError,
        QueryData,
        QueryKeyType
      >,
  ) {
    const [knownOptions] = useState<SelectKnownOptions<SelectOptionValue<Model, Name>>>(
      () => new Map(),
    );
    const mode = resolveSelectMode(props);
    const {
      options,
      source,
      selectedOptions,
      showSearch = true,
      virtual,
      placeholder,
      autoFocus,
      multiple,
      allowClear,
      maxTagCount,
      maxSelectedCount,
      slotProps,
      renderReadOnly,
      renderOption,
      ...itemOptions
    } = props;
    if (options) {
      checkStaticOptions(options);
    }
    return (
      <TenonFormItem
        {...itemOptions}
        renderReadOnly={
          renderReadOnly ??
          (({ value }) => (
            <SelectReadOnly
              values={readSelectedValues<Model, Name>(value, mode.isMultiple)}
              mode={mode}
              options={options}
              knownOptions={knownOptions}
              selectedOptions={selectedOptions}
            />
          ))
        }
      >
        {({ field, controlProps }) => (
          <SelectControl
            field={field}
            controlProps={controlProps}
            mode={mode}
            options={options}
            source={source}
            selectedOptions={selectedOptions}
            knownOptions={knownOptions}
            showSearch={showSearch}
            virtual={virtual}
            placeholder={placeholder}
            autoFocus={autoFocus}
            renderOption={renderOption}
            hasLabel={hasContent(itemOptions.label)}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormSelect;
}
