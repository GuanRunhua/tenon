import type {
  DeepKeys,
  FormApi,
  FormAsyncValidateOrFn,
  FormOptions,
  FormValidateOrFn,
} from "@tanstack/react-form";

import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import type { TenonErrorCode, TenonRemoteException } from "@tenon/exceptions";

// Opted-in submission metadata: the business value moves under data, beside the reporter bound to
// this submission attempt.
export type TenonManagedSubmitMeta<Data> = {
  data: Data;
  reportFailure: (error: unknown) => void;
};

// Binds a semantic error code to the model field that displays it, or to a resolver that picks the
// field from the failure's data, such as a name collision's locale. Unbound codes, and a resolver
// that returns undefined, stay form-level.
export type TenonFormErrorFields<Model> = Partial<
  Record<
    TenonErrorCode,
    DeepKeys<Model> | ((error: TenonRemoteException) => DeepKeys<Model> | undefined)
  >
>;

// useTenonForm keeps native options while business onSubmit receives managed metadata and its
// action key, alongside the optional semantic error bindings.
export type TenonFormOptions<
  Model,
  OnMount extends undefined | FormValidateOrFn<Model>,
  OnChange extends undefined | FormValidateOrFn<Model>,
  OnChangeAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnBlur extends undefined | FormValidateOrFn<Model>,
  OnBlurAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnSubmit extends undefined | FormValidateOrFn<Model>,
  OnSubmitAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnDynamic extends undefined | FormValidateOrFn<Model>,
  OnDynamicAsync extends undefined | FormAsyncValidateOrFn<Model>,
  OnServer extends undefined | FormAsyncValidateOrFn<Model>,
  Data,
> = Omit<
  FormOptions<
    Model,
    OnMount,
    OnChange,
    OnChangeAsync,
    OnBlur,
    OnBlurAsync,
    OnSubmit,
    OnSubmitAsync,
    OnDynamic,
    OnDynamicAsync,
    OnServer,
    TenonManagedSubmitMeta<Data>
  >,
  "onSubmitMeta" | "onSubmit"
> & {
  errorFields?: TenonFormErrorFields<NoInfer<Model>>;
  onSubmit?: (submission: {
    value: Model;
    formApi: FormApi<
      Model,
      OnMount,
      OnChange,
      OnChangeAsync,
      OnBlur,
      OnBlurAsync,
      OnSubmit,
      OnSubmitAsync,
      OnDynamic,
      OnDynamicAsync,
      OnServer,
      TenonManagedSubmitMeta<Data>
    >;
    meta: TenonManagedSubmitMeta<Data>;
    idempotencyKey: string;
  }) => unknown;
};

// One native form's structured server feedback, translated only while rendering.
export type TenonServerFeedbackState = {
  fields: ReadonlyMap<string, readonly FormFieldError[]>;
  formErrors: readonly unknown[];
};
