import type {
  DeepKeys,
  DeepValue,
  FieldApi,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
  UseFieldOptionsBound,
  ValidationErrorMap,
} from "@tanstack/react-form";
import type { QueryKey } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  TenonFormCheckbox as CheckboxControl,
  formatCheckboxReadOnly,
} from "../components/tenon-form-checkbox/tenon-form-checkbox.tsx";
import { createTenonFormDependency } from "../components/tenon-form-dependency/tenon-form-dependency.tsx";
import { TenonFormField } from "../components/tenon-form-field/tenon-form-field.tsx";
import type {
  TenonFormItemPresentationProps,
  TenonControlAssociations,
} from "../components/tenon-form-field/tenon-form-field.tsx";
import {
  TenonFormInput as InputControl,
  formatInputReadOnly,
} from "../components/tenon-form-input/tenon-form-input.tsx";
import {
  TenonFormNumberInput as NumberInputControl,
  createDraftSubmitCheck,
  formatNumberInputReadOnly,
} from "../components/tenon-form-number-input/tenon-form-number-input.tsx";
import { SelectReadOnly } from "../components/tenon-form-select/components/select-read-only/select-read-only.tsx";
import { TenonFormSelect as SelectControl } from "../components/tenon-form-select/tenon-form-select.tsx";
import type { SelectKnownOptions } from "../components/tenon-form-select/types/tenon-form-select.types.ts";
import { resolveSelectMode } from "../components/tenon-form-select/utils/select-mode.util.ts";
import {
  checkStaticOptions,
  readSelectedValues,
} from "../components/tenon-form-select/utils/select-option.util.ts";
import {
  TenonFormSwitch as SwitchControl,
  formatSwitchReadOnly,
} from "../components/tenon-form-switch/tenon-form-switch.tsx";
import {
  TenonFormTextarea as TextareaControl,
  formatTextareaReadOnly,
} from "../components/tenon-form-textarea/tenon-form-textarea.tsx";
import type {
  BooleanFieldName,
  MultipleSelectFieldName,
  NumberReadOnlyMode,
  ReadOnlyNumberFieldName,
  SelectFieldName,
  SelectOptionValue,
  TenonFormCheckboxProps,
  TenonFormInputProps,
  TenonFormNumberInputProps,
  TenonFormSelectOption,
  TenonFormSelectProps,
  TenonFormSwitchProps,
  TenonFormTextareaProps,
  TextFieldName,
} from "../types/tenon-form-fields.types.ts";
import { hasContent } from "../utils/react-node.util.ts";
import { useTenonFormScope } from "./use-tenon-form-scope.ts";

// Selects the errors an Item's row shows from its field's error map. Only NumberInput narrows it,
// so its draft message is not joined with errors about the value behind the draft.
const FieldErrorsContext = createContext(
  (errorMap: ValidationErrorMap): ValidationErrorMap => errorMap,
);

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
  // Field options shared by the Item and every member. Separate validator generics retain native
  // callback, schema and inferred error types for the selected name.
  type TenonFormFieldOptions<
    Name extends DeepKeys<Model>,
    OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  > = Pick<
    UseFieldOptionsBound<
      Model,
      Name,
      DeepValue<Model, Name>,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync
    >,
    "name" | "validators" | "listeners" | "asyncAlways" | "asyncDebounceMs" | "mode"
  > &
    TenonFormItemPresentationProps<DeepValue<Model, Name>, Name> & {
      defaultValue?: never;
      defaultMeta?: never;
      disableErrorFlat?: never;
      form?: never;
      value?: never;
      errorMap?: never;
      error?: never;
      isTouched?: never;
      isValid?: never;
      store?: never;
      controlProps?: never;
    };
  // A member accepts only names of its value kind and adds its control's props.
  type TenonFormMember<Kind extends DeepKeys<Model>, MemberProps> = <
    const Name extends Kind,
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
      MemberProps,
  ) => ReactNode;

  return useMemo(() => {
    // Registers one native field and hands its FieldApi and generated associations to a custom control.
    function TenonFormItem<
      const Name extends DeepKeys<Model>,
      OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnChangeAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnSubmitAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnDynamic extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
      OnDynamicAsync extends
        | undefined
        | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    >(
      props: TenonFormFieldOptions<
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
      > & {
        children: (binding: {
          field: FieldApi<
            Model,
            Name,
            DeepValue<Model, Name>,
            OnMount,
            OnChange,
            OnChangeAsync,
            OnBlur,
            OnBlurAsync,
            OnSubmit,
            OnSubmitAsync,
            OnDynamic,
            OnDynamicAsync,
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
          >;
          controlProps: TenonControlAssociations;
        }) => ReactNode;
      },
    ) {
      const {
        name,
        validators,
        listeners,
        asyncAlways,
        asyncDebounceMs,
        mode,
        children,
        ...presentation
      } = props;
      const selectErrors = useContext(FieldErrorsContext);
      return (
        <form.Field<
          Name,
          DeepValue<Model, Name>,
          OnMount,
          OnChange,
          OnChangeAsync,
          OnBlur,
          OnBlurAsync,
          OnSubmit,
          OnSubmitAsync,
          OnDynamic,
          OnDynamicAsync
        >
          name={name}
          validators={validators}
          listeners={listeners}
          asyncAlways={asyncAlways}
          asyncDebounceMs={asyncDebounceMs}
          mode={mode}
        >
          {(field) => (
            <TenonFormField
              {...presentation}
              name={name}
              store={form.store}
              value={field.state.value}
              errorMap={selectErrors(field.state.meta.errorMap)}
              isTouched={field.state.meta.isTouched}
              isValid={field.state.meta.isValid}
              clearServerError={() => {
                if (field.state.meta.errorMap.onServer !== undefined) {
                  field.setErrorMap({ onServer: undefined });
                }
              }}
            >
              {(controlProps) => children({ field, controlProps })}
            </TenonFormField>
          )}
        </form.Field>
      );
    }

    // Each member registers through the Item, renders its control adapter with the native binding
    // and supplies the default read-only display unless the page replaces it. Top-level control
    // attributes travel to the adapter as one group, which forwards them unchanged.
    const TenonFormInput: TenonFormMember<TextFieldName<Model>, TenonFormInputProps> = ({
      type,
      placeholder,
      autoComplete,
      maxLength,
      autoFocus,
      slotProps,
      renderReadOnly,
      ...options
    }) => {
      const attributes = { type, placeholder, autoComplete, maxLength, autoFocus };
      return (
        <TenonFormItem
          {...options}
          renderReadOnly={renderReadOnly ?? (({ value }) => formatInputReadOnly(value, type))}
        >
          {(binding) => <InputControl {...binding} {...attributes} slotProps={slotProps} />}
        </TenonFormItem>
      );
    };
    const TenonFormTextarea: TenonFormMember<TextFieldName<Model>, TenonFormTextareaProps> = ({
      placeholder,
      rows,
      maxLength,
      autoFocus,
      slotProps,
      renderReadOnly,
      ...options
    }) => {
      const attributes = { placeholder, rows, maxLength, autoFocus };
      return (
        <TenonFormItem
          {...options}
          renderReadOnly={renderReadOnly ?? (({ value }) => formatTextareaReadOnly(value))}
        >
          {(binding) => <TextareaControl {...binding} {...attributes} slotProps={slotProps} />}
        </TenonFormItem>
      );
    };
    const TenonFormCheckbox: TenonFormMember<BooleanFieldName<Model>, TenonFormCheckboxProps> = ({
      children,
      slotProps,
      renderReadOnly,
      ...options
    }) => {
      const { t } = useTranslation(["common"]);
      return (
        <TenonFormItem
          {...options}
          renderReadOnly={renderReadOnly ?? (({ value }) => formatCheckboxReadOnly(value, t))}
        >
          {(binding) => (
            <CheckboxControl {...binding} slotProps={slotProps}>
              {children}
            </CheckboxControl>
          )}
        </TenonFormItem>
      );
    };
    const TenonFormSwitch: TenonFormMember<BooleanFieldName<Model>, TenonFormSwitchProps> = ({
      children,
      slotProps,
      renderReadOnly,
      ...options
    }) => {
      const { t } = useTranslation(["common"]);
      return (
        <TenonFormItem
          {...options}
          renderReadOnly={renderReadOnly ?? (({ value }) => formatSwitchReadOnly(value, t))}
        >
          {(binding) => (
            <SwitchControl {...binding} slotProps={slotProps}>
              {children}
            </SwitchControl>
          )}
        </TenonFormItem>
      );
    };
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
      OnDynamicAsync extends
        | undefined
        | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    >(
      props: TenonFormFieldOptions<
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
      const { hasDraft } = useTenonFormScope(form.store);
      const {
        decimalScale,
        fixedDecimalScale,
        thousandSeparator,
        prefix,
        suffix,
        allowNegative,
        placeholder,
        autoFocus,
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
      // While the draft's message shows it alone describes the field; the model's other errors
      // are about the value behind the draft and show again once the draft resolves.
      const selectErrors = (errorMap: ValidationErrorMap) =>
        errorMap.onSubmit === incompleteMessage ? { onSubmit: incompleteMessage } : errorMap;
      return (
        <FieldErrorsContext.Provider value={selectErrors}>
          <TenonFormItem
            {...options}
            validators={{
              ...validators,
              onSubmit: createDraftSubmitCheck<Model, Name>(
                validators?.onSubmit,
                () => hasDraft(options.name),
                incompleteMessage,
              ),
            }}
            renderReadOnly={
              renderReadOnly ?? (({ value }) => formatNumberInputReadOnly(value, format))
            }
          >
            {(binding) => (
              <NumberInputControl
                {...binding}
                {...format}
                placeholder={placeholder}
                autoFocus={autoFocus}
                slotProps={slotProps}
                incompleteMessage={incompleteMessage}
              />
            )}
          </TenonFormItem>
        </FieldErrorsContext.Provider>
      );
    }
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
      OnDynamicAsync extends
        | undefined
        | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
    >(
      props: TenonFormFieldOptions<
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
          {(binding) => (
            <SelectControl
              {...binding}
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
    return {
      TenonFormDependency: createTenonFormDependency(form),
      TenonFormItem,
      TenonFormInput,
      TenonFormTextarea,
      TenonFormCheckbox,
      TenonFormSwitch,
      TenonFormSelect,
      TenonFormNumberInput,
    };
  }, [form]);
}
