import type {
  DeepKeys,
  DeepValue,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useMemo } from "react";
import type { ReactNode } from "react";

import { TenonFormField } from "../components/tenon-form-field/tenon-form-field.tsx";
import type {
  TenonFormItemPresentationProps,
  TenonControlAssociations,
} from "../components/tenon-form-field/tenon-form-field.tsx";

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
    // Separate validator generics retain native callback, schema and inferred error types.
    function Item<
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
      props: Pick<
        Parameters<
          typeof form.Field<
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
        >[0],
        "name" | "validators" | "listeners" | "asyncAlways" | "asyncDebounceMs" | "mode"
      > &
        TenonFormItemPresentationProps<DeepValue<Model, Name>, Name> & {
          children: (binding: {
            field: Parameters<
              Parameters<
                typeof form.Field<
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
              >[0]["children"]
            >[0];
            controlProps: TenonControlAssociations;
          }) => ReactNode;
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
              errorMap={field.state.meta.errorMap}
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
    return { Item };
  }, [form]);
}
