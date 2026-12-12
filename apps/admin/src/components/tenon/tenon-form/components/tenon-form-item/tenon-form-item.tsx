import type {
  DeepKeys,
  DeepValue,
  FieldApi,
  FieldAsyncValidateOrFn,
  FieldValidateOrFn,
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
  Updater,
} from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-form";
import type { ReactNode } from "react";

import type { FormFieldError } from "#/lib/utils/form-error.util.ts";

import type { FieldValidity } from "../../factories/field-validity.factory.ts";
import type { FieldValidityForm } from "../../hooks/use-field-validity.ts";
import { useTenonFormScope } from "../../hooks/use-tenon-form-scope.ts";
import type { TenonFormInstance } from "../../tenon-form.tsx";
import type { TenonFormFieldOptions } from "../../types/tenon-form-fields.types.ts";
import { TenonFormField } from "../tenon-form-field/tenon-form-field.tsx";
import type { TenonControlAssociations } from "../tenon-form-field/tenon-form-field.tsx";

const NO_SERVER_ERRORS: readonly FormFieldError[] = [];

// Creates one form's Item. Members receive the internal Item, whose kit-internal validity option
// selects the errors a row shows; pages and native forms get the public view without it.
export function createTenonFormItem<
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
  // The Item's options: a render callback receives the native binding. errors holds the
  // displayable native and server errors, untranslated; the default row still renders them.
  type TenonFormItemProps<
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
  > = TenonFormFieldOptions<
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
  > & {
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
  };
  // The Item as pages and native forms see it, without the kit-internal validity option.
  type PublicTenonFormItem = <
    const Name extends DeepKeys<Model>,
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
    props: TenonFormItemProps<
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
    >,
  ) => ReactNode;
  // Registers one native field and hands its FieldApi and generated associations to a custom
  // control: form.Field registers the field, TenonFormField presents its row.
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
    OnDynamicAsync extends undefined | FieldAsyncValidateOrFn<Model, Name, DeepValue<Model, Name>>,
  >(
    props: TenonFormItemProps<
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
      // Kit-internal: a member's field validity selects the errors its row shows.
      validity?: Pick<FieldValidity, "selectErrors">;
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
      validity,
      ...presentation
    } = props;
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
          const { errorMap } = field.state.meta;
          const shown = validity
            ? validity.selectErrors(errorMap, serverErrors)
            : { errorMap, serverErrors };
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
  const PublicItem: PublicTenonFormItem = TenonFormItem;
  const InternalItem: TenonFormItemComponent<Model> = TenonFormItem;
  return { Item: InternalItem, PublicItem };
}

// Narrow host surface for member factories that inspect form-level field validity or metadata.
export type TenonFormMemberHost<Model> = TenonFormInstance<Model> &
  FieldValidityForm<DeepKeys<Model>> & {
    getFieldInfo: (name: DeepKeys<Model>) => {
      instance: {
        name: string;
        store: { get: () => { value: unknown; meta: { isTouched: boolean } } };
        form: { store: { subscribe: (listener: () => void) => { unsubscribe: () => void } } };
      } | null;
    };
  };

// Structural field binding passed from the internal Item to kit member factories, omitting
// form-level validator/submit generics so each member factory is parameterized only by Model.
export type TenonFormItemFieldBinding<Model, Name extends DeepKeys<Model>> = {
  name: Name;
  form: {
    state: { values: Model };
    store: {
      get: () => { isSubmitting: boolean };
      subscribe: (listener: (state: { isSubmitting: boolean }) => void) => {
        unsubscribe: () => void;
      };
    };
  };
  state: {
    value: DeepValue<Model, Name>;
    meta: {
      isTouched: boolean;
      isValid: boolean;
      errorMap: { onBlur?: unknown; onSubmit?: unknown };
    };
  };
  store: {
    get: () => { value: DeepValue<Model, Name>; meta: { isTouched: boolean } };
    subscribe: (
      listener: (state: { value: DeepValue<Model, Name>; meta: { isTouched: boolean } }) => void,
    ) => { unsubscribe: () => void };
  };
  handleChange: (updater: Updater<DeepValue<Model, Name>>) => void;
  handleBlur: () => void;
  validate: (cause: "change" | "blur") => unknown;
  setMeta: (updater: <Meta extends { isTouched: boolean }>(previous: Meta) => Meta) => void;
  getMeta: () => { errorMap: { onBlur?: unknown } };
};

// The internal Item a member factory receives.
export type TenonFormItemComponent<Model> = <
  const Name extends DeepKeys<Model>,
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
  > & {
    children: (binding: {
      errors: readonly unknown[];
      field: TenonFormItemFieldBinding<Model, Name>;
      controlProps: TenonControlAssociations;
    }) => ReactNode;
    validity?: Pick<FieldValidity, "selectErrors">;
  },
) => ReactNode;
