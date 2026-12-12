import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
} from "@tanstack/react-form";
import { use } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import {
  formatSliderValue,
  isSliderValueInDomain,
  validateSliderDomain,
} from "#/components/tenon/tenon-slider/utils/slider-value.util.ts";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import { useTenonFormConfig } from "../../../hooks/use-tenon-form-config.ts";
import type { TenonFormFieldOptions } from "../../../types/tenon-form-fields.types.ts";
import type {
  SliderFieldName,
  TenonFormSliderProps,
} from "../../../types/tenon-form-slider.types.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import type { TenonFormSlider } from "../tenon-form-slider.tsx";
import { isSliderFieldValue } from "../utils/slider-field-value.util.ts";

const sliderModuleLoader = createLazyModuleLoader(() => import("../tenon-form-slider.tsx"));

function LazySliderControl<Model, Name extends SliderFieldName<Model> & DeepKeys<Model>>(
  props: ComponentProps<typeof TenonFormSlider<Model, Name>>,
) {
  const { TenonFormSlider: Control } = use(sliderModuleLoader.load());
  return <Control {...props} />;
}

// Binds Slider to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormSlider<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
) {
  // Intrinsic numeric validation stays registered even when presentation hides the control.
  function TenonFormSlider<
    const Name extends SliderFieldName<Model> & DeepKeys<Model>,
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
      TenonFormSliderProps<Model, NoInfer<Name>>,
  ) {
    const { t } = useTranslation(["common"]);
    const profile = useTenonFormConfig();
    const {
      range = false,
      min = 0,
      max = 100,
      step = 1,
      marks,
      formatValue,
      thumbLabels,
      onValueCommitted,
      validators,
      renderReadOnly,
      ...options
    } = props;
    validateSliderDomain(min, max, step);
    const isReadOnly = options.readOnly ?? profile.readOnly;
    const validity = useFieldValidity(form, options.name, {
      kind: "constraint",
      check: (value) => {
        if (isReadOnly) {
          return undefined;
        }
        return isSliderFieldValue<Model, Name>(value, range) &&
          isSliderValueInDomain(value, min, max, step)
          ? undefined
          : t("form.slider.invalid");
      },
      activation: "touch",
    });
    return (
      <TenonFormItem
        {...options}
        validators={{ ...validators, ...validity.validators<Model, Name>(validators) }}
        validity={validity}
        renderReadOnly={
          renderReadOnly ??
          (({ value }) =>
            isSliderFieldValue<Model, Name>(value, range)
              ? formatSliderValue(value, formatValue)
              : String(value))
        }
      >
        {({ field, controlProps }) => (
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={sliderModuleLoader.reset}
          >
            <LazySliderControl
              key={`${options.name}/${range}/${validity.retirement}`}
              field={field}
              controlProps={controlProps}
              range={range}
              min={min}
              max={max}
              step={step}
              marks={marks}
              formatValue={formatValue}
              thumbLabels={thumbLabels}
              onValueCommitted={onValueCommitted}
            />
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormSlider;
}
