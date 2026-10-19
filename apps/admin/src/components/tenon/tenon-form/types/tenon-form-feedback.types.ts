import type {
  DeepKeys,
  FormAsyncValidateOrFn,
  FormOptions,
  FormValidateOrFn,
} from "@tanstack/react-form";

import type { FormFieldError } from "#/lib/utils/form-error.util.ts";
import type { TenonErrorCode } from "@tenon/exceptions";

// Opted-in submission metadata: the business value moves under data, beside the reporter bound to
// this submission attempt.
export type TenonManagedSubmitMeta<Data> = {
  data: Data;
  reportFailure: (error: unknown) => void;
};

// Binds a semantic error code to the model field that displays it; unbound codes stay form-level.
export type TenonFormErrorFields<Model> = Partial<Record<TenonErrorCode, DeepKeys<Model>>>;

// useTenonForm's input apart from the business onSubmitMeta: native useForm options whose onSubmit
// receives managed metadata, plus the optional semantic error bindings.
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
  "onSubmitMeta"
> & { errorFields?: TenonFormErrorFields<NoInfer<Model>> };

// One native form's structured server feedback, translated only while rendering.
export type TenonServerFeedbackState = {
  fields: ReadonlyMap<string, readonly FormFieldError[]>;
  formErrors: readonly unknown[];
};
