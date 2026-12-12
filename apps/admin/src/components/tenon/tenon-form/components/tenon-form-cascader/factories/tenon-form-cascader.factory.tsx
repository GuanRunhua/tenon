import type { DeepValue, FieldAsyncValidateOrFn, FieldValidateOrFn } from "@tanstack/react-form";
import { use, useMemo } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type {
  CascaderFieldName,
  TenonFormCascaderProps,
} from "../../../types/tenon-form-cascader.types.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import type { CascaderReadOnly, TenonFormCascader } from "../tenon-form-cascader.tsx";
import {
  buildCascaderIndex,
  checkCascaderConfig,
  getCascaderCountIssue,
} from "../utils/cascader-core.util.ts";

const cascaderModuleLoader = createLazyModuleLoader(() => import("../tenon-form-cascader.tsx"));

function LazyCascaderControl<Model, Name extends CascaderFieldName<Model>>(
  props: ComponentProps<typeof TenonFormCascader<Model, Name>>,
) {
  const { TenonFormCascader: Control } = use(cascaderModuleLoader.load());
  return <Control {...props} />;
}

function LazyCascaderReadOnly(props: ComponentProps<typeof CascaderReadOnly>) {
  const { CascaderReadOnly: ReadOnly } = use(cascaderModuleLoader.load());
  return <ReadOnly {...props} />;
}

// Binds Cascader to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormCascader<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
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
            <LazyBoundary
              fallback={<TenonFormControlFallback />}
              variant="inline"
              onRetry={cascaderModuleLoader.reset}
            >
              <LazyCascaderReadOnly
                store={form.store}
                name={String(name)}
                field={form.getFieldInfo(item.name).instance ?? undefined}
                index={index}
                value={value}
                multiple={multiple}
                maxTagCount={maxTagCount}
                disabled={item.disabled ?? profile.disabled}
              />
            </LazyBoundary>
          ))
        }
      >
        {({ field, controlProps }) => (
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={cascaderModuleLoader.reset}
          >
            <LazyCascaderControl<Model, Name>
              field={field}
              controlProps={controlProps}
              index={index}
              multiple={multiple}
              allowClear={allowClear}
              maxSelected={maxSelected}
              maxTagCount={maxTagCount}
              showSearch={showSearch ?? profile.cascader.showSearch}
            />
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormCascader;
}
