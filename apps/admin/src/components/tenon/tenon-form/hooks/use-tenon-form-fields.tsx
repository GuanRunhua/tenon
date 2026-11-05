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
import { useSelector } from "@tanstack/react-form";
import type { QueryKey } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  formatSliderValue,
  isSliderValueInDomain,
  validateSliderDomain,
} from "#/components/tenon/tenon-slider/utils/slider-value.util.ts";
import type { FormFieldError } from "#/lib/utils/form-error.util.ts";

import { TenonFormAutoComplete as AutoCompleteControl } from "../components/tenon-form-autocomplete/tenon-form-autocomplete.tsx";
import {
  TenonFormCascader as CascaderControl,
  CascaderReadOnly,
} from "../components/tenon-form-cascader/tenon-form-cascader.tsx";
import {
  buildCascaderIndex,
  checkCascaderConfig,
  getCascaderCountIssue,
} from "../components/tenon-form-cascader/utils/cascader-core.util.ts";
import {
  TenonFormCheckboxGroup as CheckboxGroupControl,
  formatCheckboxGroupReadOnly,
  checkCheckboxGroupOptions,
  checkCheckboxGroupBounds,
  getCheckboxCountFailure,
} from "../components/tenon-form-checkbox-group/tenon-form-checkbox-group.tsx";
import {
  TenonFormCheckbox as CheckboxControl,
  formatCheckboxReadOnly,
} from "../components/tenon-form-checkbox/tenon-form-checkbox.tsx";
import {
  TenonFormDatePicker as DateControl,
  formatDateReadOnly,
} from "../components/tenon-form-date-picker/tenon-form-date-picker.tsx";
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
import { createTenonFormList } from "../components/tenon-form-list/tenon-form-list.tsx";
import {
  TenonFormNumberInput as NumberInputControl,
  createDraftSubmitCheck,
  formatNumberInputReadOnly,
} from "../components/tenon-form-number-input/tenon-form-number-input.tsx";
import {
  TenonFormRadioGroup as RadioControl,
  checkRadioOptions,
  formatRadioReadOnly,
} from "../components/tenon-form-radio-group/tenon-form-radio-group.tsx";
import { SelectReadOnly } from "../components/tenon-form-select/components/select-read-only/select-read-only.tsx";
import { TenonFormSelect as SelectControl } from "../components/tenon-form-select/tenon-form-select.tsx";
import type { SelectKnownOptions } from "../components/tenon-form-select/types/tenon-form-select.types.ts";
import { resolveSelectMode } from "../components/tenon-form-select/utils/select-mode.util.ts";
import {
  checkStaticOptions,
  readSelectedValues,
} from "../components/tenon-form-select/utils/select-option.util.ts";
import { TenonFormSlider as SliderControl } from "../components/tenon-form-slider/tenon-form-slider.tsx";
import { isSliderFieldValue } from "../components/tenon-form-slider/utils/slider-field-value.util.ts";
import {
  TenonFormSwitch as SwitchControl,
  formatSwitchReadOnly,
} from "../components/tenon-form-switch/tenon-form-switch.tsx";
import { TagInputReadOnly } from "../components/tenon-form-tag-input/components/tag-input-read-only/tag-input-read-only.tsx";
import { TenonFormTagInput as TagInputControl } from "../components/tenon-form-tag-input/tenon-form-tag-input.tsx";
import {
  TenonFormTextarea as TextareaControl,
  formatTextareaReadOnly,
} from "../components/tenon-form-textarea/tenon-form-textarea.tsx";
import { TenonFormTimePicker as TimeControl } from "../components/tenon-form-time-picker/tenon-form-time-picker.tsx";
import {
  TenonFormTreeSelect as TreeSelectControl,
  TreeSelectReadOnly,
} from "../components/tenon-form-tree-select/tenon-form-tree-select.tsx";
import type { TreeSelectSelection } from "../components/tenon-form-tree-select/tenon-form-tree-select.tsx";
import {
  TenonFormUpload as UploadControl,
  isUploadFieldValue,
} from "../components/tenon-form-upload/tenon-form-upload.tsx";
import { TenonFormValueSymbol } from "../components/tenon-form-value-symbol/tenon-form-value-symbol.tsx";
import type { TenonFormAutoCompleteProps } from "../types/tenon-form-autocomplete.types.ts";
import type {
  CascaderFieldName,
  TenonFormCascaderProps,
} from "../types/tenon-form-cascader.types.ts";
import type {
  DateFieldName,
  DateMode,
  TenonFormDateProps,
} from "../types/tenon-form-date.types.ts";
import type {
  CheckboxGroupFieldName,
  TenonFormCheckboxGroupProps,
  RadioFieldName,
  TenonFormRadioGroupProps,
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
import type { SliderFieldName, TenonFormSliderProps } from "../types/tenon-form-slider.types.ts";
import type { TagFieldName, TenonFormTagInputProps } from "../types/tenon-form-tag.types.ts";
import type {
  TenonFormTimePickerProps,
  TimeFieldName,
  TimeClearMode,
} from "../types/tenon-form-time.types.ts";
import type {
  TenonFormTreeSelectProps,
  TreeSelectFieldName,
} from "../types/tenon-form-tree-select.types.ts";
import type { UploadFieldName, TenonFormUploadProps } from "../types/tenon-form-upload.types.ts";
import { formatCalendarDate } from "../utils/date-format.util.ts";
import { getDateTimeValueIssue, resolveDateTimeBounds } from "../utils/date-time-value.util.ts";
import { createDateValidator, createDateAsyncValidator } from "../utils/date-validation.util.ts";
import {
  getDateValueIssue,
  getLocalDateLimit,
  resolveDateBounds,
} from "../utils/date-value.util.ts";
import type { DateBounds, DateIssue } from "../utils/date-value.util.ts";
import {
  createGuardedValidator,
  createGuardedAsyncValidator,
} from "../utils/guarded-validator.util.ts";
import { hasContent } from "../utils/react-node.util.ts";
import { getTagConditions, readTags } from "../utils/tag-value.util.ts";
import { getTimeValueIssue, resolveTimeBounds } from "../utils/time-value.util.ts";
import type { TimeIssue } from "../utils/time-value.util.ts";
import { useConstraintGuard } from "./use-constraint-guard.ts";
import { useTenonDateConfig } from "./use-tenon-date-config.ts";
import { useTenonFormConfig } from "./use-tenon-form-config.ts";
import { useTenonFormScope } from "./use-tenon-form-scope.ts";
import { useUploadField } from "./use-upload-field.ts";

// Selects the errors an Item's row shows from its field's error map and server issues. Only
// NumberInput narrows them, so its draft message is not joined with errors about the value behind
// the draft.
const FieldErrorsContext = createContext(
  (
    errorMap: ValidationErrorMap,
    serverErrors: readonly FormFieldError[],
  ): { errorMap: ValidationErrorMap; serverErrors: readonly FormFieldError[] } => ({
    errorMap,
    serverErrors,
  }),
);
const NO_SERVER_ERRORS: readonly FormFieldError[] = [];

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
        // errors holds the displayable native and server errors, untranslated; the default row
        // still renders them.
        children: (binding: {
          errors: readonly unknown[];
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
      const { serverFeedback } = useTenonFormScope(form.store);
      const serverErrors = useSelector(
        serverFeedback,
        (state) => state.fields.get(name) ?? NO_SERVER_ERRORS,
      );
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
          {(field) => {
            const shown = selectErrors(field.state.meta.errorMap, serverErrors);
            return (
              <TenonFormField
                {...presentation}
                name={name}
                store={form.store}
                value={field.state.value}
                errorMap={shown.errorMap}
                serverErrors={shown.serverErrors}
                isTouched={field.state.meta.isTouched}
                isValid={field.state.meta.isValid}
              >
                {(controlProps, errors) => children({ field, controlProps, errors })}
              </TenonFormField>
            );
          }}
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
      passwordVisible,
      onPasswordVisibleChange,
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
          {({ field, controlProps }) => (
            <InputControl
              field={field}
              controlProps={controlProps}
              {...attributes}
              passwordVisible={passwordVisible}
              onPasswordVisibleChange={onPasswordVisibleChange}
              slotProps={slotProps}
            />
          )}
        </TenonFormItem>
      );
    };
    // Autocomplete retains native free text and event details while sharing one bound Item.
    const TenonFormAutoComplete: TenonFormMember<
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
          {({ field, controlProps }) => (
            <TextareaControl
              field={field}
              controlProps={controlProps}
              {...attributes}
              slotProps={slotProps}
            />
          )}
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
          {({ field, controlProps }) => (
            <CheckboxControl field={field} controlProps={controlProps} slotProps={slotProps}>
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
          {({ field, controlProps }) => (
            <SwitchControl field={field} controlProps={controlProps} slotProps={slotProps}>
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
      // While the draft's message shows it alone describes the field; the model's other errors
      // are about the value behind the draft and show again once the draft resolves.
      const selectErrors = (
        errorMap: ValidationErrorMap,
        serverErrors: readonly FormFieldError[],
      ) =>
        errorMap.onSubmit === incompleteMessage
          ? { errorMap: { onSubmit: incompleteMessage }, serverErrors: NO_SERVER_ERRORS }
          : { errorMap, serverErrors };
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
            {({ field, controlProps }) => (
              <NumberInputControl
                field={field}
                controlProps={controlProps}
                {...format}
                placeholder={placeholder}
                autoFocus={autoFocus}
                preserveDraftOnBlur={preserveDraftOnBlur}
                slotProps={slotProps}
                incompleteMessage={incompleteMessage}
              />
            )}
          </TenonFormItem>
        </FieldErrorsContext.Provider>
      );
    }
    // Clock members reuse the native temporal validation slots without a second field.
    function TenonFormTimePicker<
      const Name extends DeepKeys<Model> & TimeFieldName<Model>,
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
        TimeClearMode<Model, Name> &
        TenonFormTimePickerProps,
    ) {
      const { t } = useTranslation(["common"]);
      const syncSubmit = useRef<{ business: unknown; value: unknown } | undefined>(undefined);
      const {
        precision = "minute",
        min,
        max,
        allowClear = false,
        placeholder,
        autoFocus,
        slotProps,
        openOnFocus,
        open,
        defaultOpen,
        onOpenChange,
        renderReadOnly,
        validators,
        ...options
      } = props;
      const { getDraftError } = useTenonFormScope(form.store);
      const bounds = resolveTimeBounds(min, max, precision);
      const getMessage = useCallback(
        (issue: TimeIssue) =>
          t(`form.time.${issue}`, { example: precision === "second" ? "09:30:00" : "09:30" }),
        [t, precision],
      );
      const check = (value: unknown) => {
        const draft = getDraftError(options.name);
        const issue = getTimeValueIssue(value, precision, bounds);
        return draft ?? (issue ? getMessage(issue) : undefined);
      };
      return (
        <TenonFormItem
          {...options}
          validators={{
            ...validators,
            onChange: createDateValidator<Model, Name>(validators?.onChange, check),
            onChangeAsync: validators?.onChangeAsync
              ? createDateAsyncValidator<Model, Name>(validators.onChangeAsync, check)
              : undefined,
            onBlur: createDateValidator<Model, Name>(validators?.onBlur, check),
            onBlurAsync: validators?.onBlurAsync
              ? createDateAsyncValidator<Model, Name>(validators.onBlurAsync, check)
              : undefined,
            onSubmit: createDateValidator<Model, Name>(
              validators?.onSubmit,
              check,
              (business, value) => {
                syncSubmit.current = { business, value };
              },
            ),
            onSubmitAsync: createDateAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              check,
              (value) =>
                Object.is(syncSubmit.current?.value, value)
                  ? syncSubmit.current?.business
                  : undefined,
            ),
            onDynamic: validators?.onDynamic
              ? createDateValidator<Model, Name>(validators.onDynamic, check)
              : undefined,
            onDynamicAsync: validators?.onDynamicAsync
              ? createDateAsyncValidator<Model, Name>(validators.onDynamicAsync, check)
              : undefined,
          }}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) => {
              if (value === null || value === undefined) {
                return <TenonFormValueSymbol type="empty" />;
              }
              return typeof value === "string" ? value : getMessage("invalid");
            })
          }
        >
          {({ field, controlProps }) => (
            <TimeControl
              key={options.name}
              field={field}
              controlProps={controlProps}
              precision={precision}
              bounds={bounds}
              getMessage={getMessage}
              allowClear={allowClear}
              placeholder={placeholder}
              autoFocus={autoFocus}
              slotProps={slotProps}
              openOnFocus={openOnFocus}
              open={open}
              defaultOpen={defaultOpen}
              onOpenChange={onOpenChange}
            />
          )}
        </TenonFormItem>
      );
    }
    // The two public members share only calendar interaction and native validator composition.
    function createDateMember<IsRange extends boolean>(isRange: IsRange) {
      return function TenonDateMember<
        const Name extends DeepKeys<Model> &
          (DateFieldName<Model, IsRange, "date"> | DateFieldName<Model, IsRange, "string">),
        OnMount extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnChange extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnChangeAsync extends
          | undefined
          | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnBlur extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnBlurAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnSubmit extends undefined | FieldValidateOrFn<Model, Name, DeepValue<Model, Name>>,
        OnSubmitAsync extends
          | undefined
          | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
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
          DateMode<Model, Name, IsRange> &
          TenonFormDateProps<IsRange>,
      ) {
        const { t } = useTranslation(["common"]);
        // A generated async guard must retain this pass's caller sync result, not its old intrinsic slot.
        const syncSubmit = useRef<{ business: unknown; value: unknown } | undefined>(undefined);
        const {
          valueType = "date",
          showTime = false,
          precision = "minute",
          openOnFocus,
          open,
          defaultOpen,
          onOpenChange,
          allowClear = false,
          allowOpenRange = false,
          format,
          timeZone,
          minDate,
          maxDate,
          placeholder,
          autoFocus,
          slotProps,
          renderReadOnly,
          validators,
          ...options
        } = props;
        const formConfig = useTenonFormConfig();
        const config = useTenonDateConfig({ format, timeZone }, valueType);
        const dateTimeBounds =
          showTime && !config.issue
            ? resolveDateTimeBounds(minDate, maxDate, valueType, config.timeZone, precision)
            : { issue: config.issue };
        const dayLimit = (limit: Date | string | null | undefined) =>
          valueType === "string" ? getLocalDateLimit(limit) : limit;
        let bounds: DateBounds;
        if (config.issue) {
          bounds = { issue: config.issue };
        } else {
          bounds = showTime
            ? (dateTimeBounds.days ?? { issue: dateTimeBounds.issue })
            : resolveDateBounds(dayLimit(minDate), dayLimit(maxDate), config.timeZone);
        }
        const exampleDate = config.compiled
          ? formatCalendarDate("2026-02-01", config.compiled)
          : "yyyy-mm-dd";
        const exampleClock = precision === "second" ? "09:30:00" : "09:30";
        const { getDraftError } = useTenonFormScope(form.store);
        // Stable per language and format, so the control's draft registration does not churn.
        const getMessage = useCallback(
          (issue: DateIssue) =>
            t(showTime ? `form.dateTime.${issue}` : `form.date.${issue}`, {
              example: exampleDate + (showTime ? ` ${exampleClock}` : ""),
            }),
          [t, exampleDate, exampleClock, showTime],
        );
        // Change/blur check committed values/business rules; showTime drafts own a separate submit blocker.
        const checkValue = (value: unknown) => {
          const issue =
            config.issue ??
            (showTime
              ? getDateTimeValueIssue(
                  value,
                  isRange,
                  valueType,
                  config.timeZone,
                  precision,
                  dateTimeBounds,
                )
              : getDateValueIssue(
                  value,
                  isRange,
                  valueType,
                  config.timeZone,
                  bounds,
                  allowOpenRange,
                ));
          return issue ? getMessage(issue) : undefined;
        };
        const check = (value: unknown) => getDraftError(options.name) ?? checkValue(value);
        const checkEdit = showTime ? checkValue : check;
        return (
          <TenonFormItem
            {...options}
            validators={{
              ...validators,
              onMount: validators?.onMount,
              onChange: createDateValidator<Model, Name>(validators?.onChange, checkEdit),
              onChangeAsync: validators?.onChangeAsync
                ? createDateAsyncValidator<Model, Name>(validators.onChangeAsync, checkEdit)
                : undefined,
              onBlur: createDateValidator<Model, Name>(validators?.onBlur, checkEdit),
              onBlurAsync: validators?.onBlurAsync
                ? createDateAsyncValidator<Model, Name>(validators.onBlurAsync, checkEdit)
                : undefined,
              onSubmit: createDateValidator<Model, Name>(
                validators?.onSubmit,
                check,
                (business, value) => {
                  syncSubmit.current = { business, value };
                },
              ),
              onSubmitAsync: createDateAsyncValidator<Model, Name>(
                validators?.onSubmitAsync,
                check,
                (value) =>
                  Object.is(syncSubmit.current?.value, value)
                    ? syncSubmit.current?.business
                    : undefined,
              ),
              onDynamic: validators?.onDynamic
                ? createDateValidator<Model, Name>(validators.onDynamic, check)
                : undefined,
              onDynamicAsync: validators?.onDynamicAsync
                ? createDateAsyncValidator<Model, Name>(validators.onDynamicAsync, check)
                : undefined,
            }}
            renderReadOnly={
              renderReadOnly ??
              (({ value }) =>
                formatDateReadOnly(
                  value,
                  isRange,
                  valueType,
                  config,
                  getMessage("invalid"),
                  showTime,
                  precision,
                ))
            }
          >
            {({ field, controlProps }) => (
              <DateControl
                key={`${options.name}:${valueType}:${config.pattern}:${config.locale.code}:${config.timeZone}:${showTime}:${precision}:${options.disabled ?? formConfig.disabled}`}
                field={field}
                controlProps={controlProps}
                config={config}
                bounds={bounds}
                validationBounds={showTime ? dateTimeBounds : bounds}
                showTime={showTime}
                precision={precision}
                openOnFocus={openOnFocus}
                open={open}
                defaultOpen={defaultOpen}
                onOpenChange={onOpenChange}
                getMessage={getMessage}
                isRange={isRange}
                valueType={valueType}
                allowClear={allowClear}
                placeholder={placeholder}
                autoFocus={autoFocus}
                slotProps={slotProps}
              />
            )}
          </TenonFormItem>
        );
      };
    }
    const TenonFormDatePicker = createDateMember(false);
    const TenonFormDateRangePicker = createDateMember(true);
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
      const guard = useConstraintGuard({
        store: form.store,
        name: options.name,
        getAttempts: () => form.store.get().submissionAttempts,
        getValue: () => form.getFieldValue(options.name),
        getMeta: () => form.getFieldMeta(options.name),
        setMeta: (update) => form.setFieldMeta(options.name, update),
        getFailure: () => {
          if (isReadOnly) {
            return undefined;
          }
          const value = form.getFieldValue(options.name);
          return isSliderFieldValue<Model, Name>(value, range) &&
            isSliderValueInDomain(value, min, max, step)
            ? undefined
            : t("form.slider.invalid");
        },
        activateOnTouch: true,
      });
      return (
        <TenonFormItem
          {...options}
          validators={{
            ...validators,
            onSubmit: createGuardedValidator<Model, Name>(validators?.onSubmit, guard.mergeSync),
            onSubmitAsync: createGuardedAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              (business) => guard.mergeAsync(business, validators?.onSubmitAsync === undefined),
            ),
          }}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) =>
              isSliderFieldValue<Model, Name>(value, range)
                ? formatSliderValue(value, formatValue)
                : String(value))
          }
        >
          {({ field, controlProps }) => (
            <SliderControl
              key={`${options.name}/${range}/${guard.retirement}`}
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
          )}
        </TenonFormItem>
      );
    }

    // The guard stays mounted outside presentation so hidden/read-only values keep their restrictions.
    function TenonFormTagInput<
      const Name extends TagFieldName<Model>,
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
        TenonFormTagInputProps,
    ) {
      const { t } = useTranslation(["common"]);
      const profile = useTenonFormConfig();
      const {
        allowClear,
        allowSubmitWith = ["duplicate", "empty_string"],
        feedbackTone,
        placeholder,
        autoFocus,
        validators,
        renderReadOnly,
        ...options
      } = props;
      const isEditable =
        !options.hidden &&
        !(options.readOnly ?? profile.readOnly) &&
        !(options.disabled ?? profile.disabled);
      const guard = useConstraintGuard({
        store: form.store,
        name: options.name,
        getAttempts: () => form.state.submissionAttempts,
        getValue: () => form.getFieldValue(options.name),
        getMeta: () => form.getFieldMeta(options.name),
        setMeta: (updater) => form.setFieldMeta(options.name, updater),
        getFailure: (draft) => {
          if (isEditable && draft.trim()) {
            return t("form.tags.pending");
          }
          const blocked = getTagConditions(readTags(form.getFieldValue(options.name))).filter(
            (condition) => !allowSubmitWith.includes(condition),
          );
          return blocked.length
            ? blocked.map((condition) => t(`form.tags.blocked_${condition}`)).join(" · ")
            : undefined;
        },
      });
      return (
        <TenonFormItem
          {...options}
          validators={{
            ...validators,
            onSubmit: createGuardedValidator<Model, Name>(validators?.onSubmit, guard.mergeSync),
            onSubmitAsync: createGuardedAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              (business) => guard.mergeAsync(business, validators?.onSubmitAsync === undefined),
            ),
          }}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) => <TagInputReadOnly value={value} tone={feedbackTone} />)
          }
        >
          {({ field, controlProps }) => (
            <TagInputControl
              key={`${options.name}:${guard.retirement}:${isEditable}`}
              field={field}
              controlProps={controlProps}
              guard={guard}
              allowClear={allowClear}
              feedbackTone={feedbackTone}
              placeholder={placeholder}
              autoFocus={autoFocus}
            />
          )}
        </TenonFormItem>
      );
    }
    // TreeSelect takes a string name, or a string-array name with `multiple`; its node type comes
    // from `treeData`, and read-only shows the path or name as `display` asks.
    function TenonFormTreeSelect<
      const Name extends TreeSelectFieldName<Model>,
      TNode extends object,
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
        TenonFormTreeSelectProps<Model, Name, TNode>,
    ) {
      const {
        treeData,
        fieldNames,
        loadChildren,
        defaultExpandedKeys,
        showLine,
        icon,
        display,
        placeholder,
        valueLabels,
        multiple,
        allowClear = false,
        leafOnly,
        checkStrictly,
        checkedStrategy,
        renderReadOnly,
        ...itemOptions
      } = props;
      const options = {
        treeData,
        fieldNames,
        loadChildren,
        defaultExpandedKeys,
        showLine,
        icon,
        display,
        placeholder,
        valueLabels,
      };
      const selection: TreeSelectSelection =
        multiple === true
          ? { isMultiple: true, isClearable: allowClear, checkStrictly, checkedStrategy }
          : { isMultiple: false, isClearable: allowClear, leafOnly };
      return (
        <TenonFormItem
          {...itemOptions}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) => (
              <TreeSelectReadOnly
                value={value}
                options={options}
                isMultiple={selection.isMultiple}
              />
            ))
          }
        >
          {({ field, controlProps }) => (
            <TreeSelectControl
              field={field}
              controlProps={controlProps}
              options={options}
              selection={selection}
            />
          )}
        </TenonFormItem>
      );
    }
    // Both radio presentations share one native registration and exact primitive value channel.
    function TenonFormRadioGroup<
      const Name extends RadioFieldName<Model>,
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
        TenonFormRadioGroupProps<Model, Name>,
    ) {
      const { t } = useTranslation(["common"]);
      const config = useTenonFormConfig();
      const { options, allowClear, optionStyle, slotProps, renderReadOnly, ...item } = props;
      checkRadioOptions(options);
      return (
        <TenonFormItem
          {...item}
          renderReadOnly={renderReadOnly ?? (({ value }) => formatRadioReadOnly(value, options, t))}
        >
          {({ field, controlProps }) => (
            <RadioControl<Model, Name>
              field={field}
              controlProps={controlProps}
              options={options}
              allowClear={allowClear}
              optionStyle={optionStyle ?? config.radioGroup.optionStyle}
              slotProps={slotProps}
            />
          )}
        </TenonFormItem>
      );
    }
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
      const guard = useConstraintGuard({
        store: form.store,
        name: item.name,
        activateOnTouch: true,
        getAttempts: () => form.state.submissionAttempts,
        getValue: () => form.getFieldValue(item.name),
        getMeta: () => form.getFieldMeta(item.name),
        setMeta: (updater) => form.setFieldMeta(item.name, updater),
        getFailure: () =>
          getCheckboxCountFailure(form.getFieldValue(item.name), minSelected, maxSelected, t),
      });
      return (
        <TenonFormItem
          {...item}
          validators={{
            ...validators,
            onSubmit: createGuardedValidator<Model, Name>(validators?.onSubmit, guard.mergeSync),
            onSubmitAsync: createGuardedAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              (business) => guard.mergeAsync(business, validators?.onSubmitAsync === undefined),
            ),
          }}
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
    // Upload owns only temporary attempts; native Item keeps canonical values and business validation.
    function TenonFormUpload<
      const Name extends UploadFieldName<Model>,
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
        TenonFormUploadProps<Model, Name>,
    ) {
      const config = useTenonFormConfig();
      const {
        name,
        upload,
        multiple = false,
        allowClear = false,
        accept,
        maxFileSize,
        maxFileCount,
        concurrency,
        renderReadOnly,
        validators,
        ...item
      } = props;
      const readOnly = props.readOnly ?? config.readOnly;
      const disabled = props.disabled ?? config.disabled;
      // Types allow single allowClear only on nullable names, so runtime never infers nullability.
      const canRemove = multiple || allowClear;
      const limits = {
        multiple,
        accept: accept ?? config.upload.accept,
        maxFileSize: maxFileSize === undefined ? config.upload.maxFileSize : maxFileSize,
        maxFileCount: maxFileCount === undefined ? config.upload.maxFileCount : maxFileCount,
        concurrency: concurrency === undefined ? config.upload.concurrency : concurrency,
      };
      const controller = useUploadField({
        store: form.store,
        name,
        limits,
        upload,
        canRemove,
        isEditable: !readOnly && !disabled && !props.hidden,
        read: () => form.getFieldValue(name),
        write: (value) => {
          if (isUploadFieldValue<Model, Name>(value, multiple, canRemove)) {
            form.setFieldValue(name, value);
          }
        },
        getAttempts: () => form.state.submissionAttempts,
        getMeta: () => form.getFieldMeta(name),
        setMeta: (updater) => form.setFieldMeta(name, updater),
      });
      // Queued, uploading or failed attempts exist only in this mounted control, so a page tab
      // cannot keep them: while any remain, leaving the page asks.
      const { registerLocalWork } = useTenonFormScope(form.store);
      const { queue } = controller;
      const hasQueuedWork = queue.getItems().length > 0;
      useLayoutEffect(
        () => (hasQueuedWork ? registerLocalWork(() => queue.getItems().length > 0) : undefined),
        [registerLocalWork, queue, hasQueuedWork],
      );
      return (
        <TenonFormItem
          {...item}
          name={name}
          validators={{
            ...validators,
            onSubmit: createGuardedValidator<Model, Name>(
              validators?.onSubmit,
              controller.guard.mergeSync,
            ),
            onSubmitAsync: createGuardedAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              (business) =>
                controller.guard.mergeAsync(business, validators?.onSubmitAsync === undefined),
            ),
          }}
          renderReadOnly={
            renderReadOnly ??
            (({ value }) => (
              <UploadControl
                key={`${name}:${controller.retirement}`}
                controller={controller}
                value={value}
                multiple={multiple}
                allowClear={allowClear}
                canRemove={canRemove}
                readOnly
                disabled={disabled}
              />
            ))
          }
        >
          {({ field, controlProps }) => (
            <UploadControl
              key={`${name}:${controller.retirement}`}
              controller={controller}
              value={field.state.value}
              multiple={multiple}
              accept={limits.accept}
              allowClear={allowClear}
              canRemove={canRemove}
              controlProps={controlProps}
              // The declared state; the view adds the workflow lock itself and keeps its queue shown.
              disabled={disabled}
              onBlur={field.handleBlur}
            />
          )}
        </TenonFormItem>
      );
    }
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
      const guard = useConstraintGuard({
        store: form.store,
        name: item.name,
        activateOnTouch: true,
        getAttempts: () => form.state.submissionAttempts,
        getValue: () => form.getFieldValue(item.name),
        getMeta: () => form.getFieldMeta(item.name),
        setMeta: (updater) => form.setFieldMeta(item.name, updater),
        getFailure: () => {
          if (!multiple) {
            return undefined;
          }
          const value = form.getFieldValue(item.name);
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
      });
      return (
        <TenonFormItem
          {...item}
          validators={{
            ...validators,
            onSubmit: createGuardedValidator<Model, Name>(validators?.onSubmit, guard.mergeSync),
            onSubmitAsync: createGuardedAsyncValidator<Model, Name>(
              validators?.onSubmitAsync,
              (business) => guard.mergeAsync(business, validators?.onSubmitAsync === undefined),
            ),
          }}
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
    return {
      TenonFormCascader,
      TenonFormUpload,
      TenonFormCheckboxGroup,
      TenonFormRadioGroup,
      TenonFormTagInput,
      TenonFormTreeSelect,
      TenonFormDependency: createTenonFormDependency(form),
      TenonFormList: createTenonFormList(form),
      TenonFormItem,
      TenonFormInput,
      TenonFormAutoComplete,
      TenonFormTextarea,
      TenonFormCheckbox,
      TenonFormSwitch,
      TenonFormSelect,
      TenonFormNumberInput,
      TenonFormTimePicker,
      TenonFormSlider,
      TenonFormDatePicker,
      TenonFormDateRangePicker,
    };
  }, [form]);
}
