import { useForm } from "@tanstack/react-form";
import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from "@tanstack/react-form";
import { useLayoutEffect } from "react";

import type {
  TenonFormOptions,
  TenonManagedSubmitMeta,
} from "../types/tenon-form-feedback.types.ts";
import { createManagedFormOptions } from "../utils/form-options.util.ts";
import { getServerFeedback } from "../utils/server-feedback.util.ts";

// Opts a native form into managed server feedback and returns the unchanged native useForm result.
// Business metadata moves under meta.data: present metadata stays required, and absent metadata is
// exactly undefined.
export function useTenonForm<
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
>(
  options: TenonFormOptions<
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
    Data
  > & { onSubmitMeta: Data },
): ReactFormExtendedApi<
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
export function useTenonForm<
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
>(
  options: TenonFormOptions<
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
    undefined
  > & { onSubmitMeta?: undefined },
): ReactFormExtendedApi<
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
  TenonManagedSubmitMeta<undefined>
>;
// Calls native useForm once. Native useForm returns a first-render copy of its options, so each
// managed attempt instead reads the options of the latest committed render from the form's feedback
// source, where a layout effect keeps them; every attempt still builds its own metadata object.
export function useTenonForm<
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
  Data = undefined,
>(
  options: TenonFormOptions<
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
    Data | undefined
  > & { onSubmitMeta?: Data },
): ReactFormExtendedApi<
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
  TenonManagedSubmitMeta<Data | undefined>
> {
  const form = useForm(createManagedFormOptions(options));
  const feedback = getServerFeedback(form);
  const { onSubmitMeta, errorFields } = options;
  useLayoutEffect(
    () =>
      feedback.manage({
        errorFields: errorFields ?? {},
        submit: (reportFailure) => form.handleSubmit({ data: onSubmitMeta, reportFailure }),
      }),
    [feedback, form, onSubmitMeta, errorFields],
  );
  return form;
}
