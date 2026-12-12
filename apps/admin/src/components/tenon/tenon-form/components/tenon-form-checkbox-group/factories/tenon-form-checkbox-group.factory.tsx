import type { DeepValue, FieldAsyncValidateOrFn, FieldValidateOrFn } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type {
  CheckboxGroupFieldName,
  TenonFormCheckboxGroupProps,
  TenonFormFieldOptions,
} from "../../../types/tenon-form-fields.types.ts";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import {
  TenonFormCheckboxGroup as CheckboxGroupControl,
  formatCheckboxGroupReadOnly,
  checkCheckboxGroupOptions,
  checkCheckboxGroupBounds,
  getCheckboxCountFailure,
} from "../tenon-form-checkbox-group.tsx";

// Binds CheckboxGroup to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormCheckboxGroup<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
) {
  // Canonical count constraints survive editable presentation and compose with native validation.
  function TenonFormCheckboxGroup<
    const Name extends CheckboxGroupFieldName<Model>,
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
      TenonFormCheckboxGroupProps<Model, Name>,
  ) {
    const {
      options,
      allowClear,
      showSelectAll,
      minSelected,
      maxSelected,
      orientation,
      renderReadOnly,
      validators,
      ...item
    } = props;
    const groupProfile = useTenonFormConfig();
    checkCheckboxGroupOptions(options);
    checkCheckboxGroupBounds(minSelected, maxSelected);
    const { t } = useTranslation(["common"]);
    const validity = useFieldValidity(form, item.name, {
      kind: "constraint",
      check: (value) => getCheckboxCountFailure(value, minSelected, maxSelected, t),
      activation: "touch",
    });
    return (
      <TenonFormItem
        {...item}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={
          renderReadOnly ?? (({ value }) => formatCheckboxGroupReadOnly(value, options, t))
        }
      >
        {({ field, controlProps }) => (
          <CheckboxGroupControl<Model, Name>
            field={field}
            controlProps={controlProps}
            options={options}
            allowClear={allowClear}
            showSelectAll={showSelectAll}
            minSelected={minSelected}
            maxSelected={maxSelected}
            orientation={orientation ?? groupProfile.checkboxGroup.orientation}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormCheckboxGroup;
}
