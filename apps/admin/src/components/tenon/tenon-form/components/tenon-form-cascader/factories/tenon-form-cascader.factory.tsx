import type {
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type {
  CascaderFieldName,
  TenonFormCascaderProps,
} from "../../../types/tenon-form-cascader.types.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type { TenonFormItemComponent } from "../../tenon-form-item/tenon-form-item.tsx";
import { TenonFormCascader as CascaderControl, CascaderReadOnly } from "../tenon-form-cascader.tsx";
import {
  buildCascaderIndex,
  checkCascaderConfig,
  getCascaderCountIssue,
} from "../utils/cascader-core.util.ts";

// Binds Cascader to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormCascader<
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
  function TenonFormCascader<
    const Name extends CascaderFieldName<Model>,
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
      TenonFormCascaderProps<Model, Name>,
  ) {
    const {
      options,
      allowClear,
      multiple,
      minSelected,
      maxSelected,
      maxTagCount,
      showSearch,
      renderReadOnly,
      validators,
      ...item
    } = props;
    const index = useMemo(() => buildCascaderIndex(options), [options]);
    checkCascaderConfig({ minSelected, maxSelected, maxTagCount });
    const profile = useTenonFormConfig();
    const { t } = useTranslation(["common"]);
    const validity = useFieldValidity(form, item.name, {
      kind: "constraint",
      check: (value) => {
        if (!multiple) {
          return undefined;
        }
        const values = Array.isArray(value) ? value : [];
        const issue = getCascaderCountIssue(values, { minSelected, maxSelected });
        if (issue === "min") {
          return t("form.cascader.minimum", { count: minSelected });
        }
        if (issue === "max") {
          return t("form.cascader.maximum", { count: maxSelected });
        }
        return undefined;
      },
      activation: "touch",
    });
    return (
      <TenonFormItem
        {...item}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={
          renderReadOnly ??
          (({ value, name }) => (
            <CascaderReadOnly
              store={form.store}
              name={String(name)}
              field={form.getFieldInfo(item.name).instance ?? undefined}
              index={index}
              value={value}
              multiple={multiple}
              maxTagCount={maxTagCount}
              disabled={item.disabled ?? profile.disabled}
            />
          ))
        }
      >
        {({ field, controlProps }) => (
          <CascaderControl<Model, Name>
            field={field}
            controlProps={controlProps}
            index={index}
            multiple={multiple}
            allowClear={allowClear}
            maxSelected={maxSelected}
            maxTagCount={maxTagCount}
            showSearch={showSearch ?? profile.cascader.showSearch}
          />
        )}
      </TenonFormItem>
    );
  }
  return TenonFormCascader;
}
