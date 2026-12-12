import type { DeepValue, FieldAsyncValidateOrFn, FieldValidateOrFn } from "@tanstack/react-form";
import { use } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

import { LazyBoundary } from "#/components/feedback/lazy-boundary/lazy-boundary.tsx";
import { createLazyModuleLoader } from "#/lib/factories/lazy-module.factory.ts";

import { useFieldValidity } from "../../../hooks/use-field-validity.ts";
import type {
  NumberReadOnlyMode,
  ReadOnlyNumberFieldName,
  TenonFormFieldOptions,
  TenonFormNumberInputProps,
} from "../../../types/tenon-form-fields.types.ts";
import { TenonFormControlFallback } from "../../tenon-form-control-fallback/tenon-form-control-fallback.tsx";
import type {
  TenonFormItemComponent,
  TenonFormMemberHost,
} from "../../tenon-form-item/tenon-form-item.tsx";
import type {
  TenonFormNumberInput,
  formatNumberInputReadOnly,
} from "../tenon-form-number-input.tsx";

const numberInputModuleLoader = createLazyModuleLoader(
  () => import("../tenon-form-number-input.tsx"),
);

function LazyNumberInputControl<Model, Name extends ReadOnlyNumberFieldName<Model>>(
  props: ComponentProps<typeof TenonFormNumberInput<Model, Name>>,
) {
  const { TenonFormNumberInput: Control } = use(numberInputModuleLoader.load());
  return <Control {...props} />;
}

function LazyNumberInputReadOnly({ args }: { args: Parameters<typeof formatNumberInputReadOnly> }) {
  const { formatNumberInputReadOnly: format } = use(numberInputModuleLoader.load());
  return format(...args);
}

// Binds NumberInput to a native form through the internal Item. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormNumberInput<Model>(
  form: TenonFormMemberHost<Model>,
  TenonFormItem: TenonFormItemComponent<Model>,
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
        renderReadOnly={
          renderReadOnly ??
          (({ value }) => (
            <LazyBoundary
              fallback={<TenonFormControlFallback />}
              variant="inline"
              onRetry={numberInputModuleLoader.reset}
            >
              <LazyNumberInputReadOnly args={[value, format]} />
            </LazyBoundary>
          ))
        }
      >
        {({ field, controlProps }) => (
          <LazyBoundary
            fallback={<TenonFormControlFallback />}
            variant="inline"
            onRetry={numberInputModuleLoader.reset}
          >
            <LazyNumberInputControl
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
          </LazyBoundary>
        )}
      </TenonFormItem>
    );
  }
  return TenonFormNumberInput;
}
