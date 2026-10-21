import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";

import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import type { TenonFormOptions } from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import { runFormSubmit } from "#/components/tenon/tenon-form/utils/form-submit-outcome.util.ts";

import type {
  TenonOverlayForm,
  TenonOverlayFormOptions,
  TenonOverlayKind,
} from "../types/tenon-overlay-form.types.ts";
import { registerOverlayForm } from "../utils/overlay-form-registry.util.ts";

// Creates the creation hook for one container kind. The hook builds on useTenonForm, so feedback is
// always managed, and replaces only onSubmit with a wrapper that records each invocation's outcome.
// Its overloads mirror useTenonForm's inference and also require onSubmit for an editable overlay;
// a form created without it is branded for a whole-form readOnly overlay only. Each call creates
// the form for exactly one opened interaction.
export function createTenonOverlayFormHook<Kind extends TenonOverlayKind>(kind: Kind) {
  function useTenonOverlayForm<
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
    options: TenonOverlayFormOptions<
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
      Data,
      true
    > & { onSubmitMeta: Data },
  ): TenonOverlayForm<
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
    Data,
    Kind,
    true
  >;
  function useTenonOverlayForm<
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
    options: TenonOverlayFormOptions<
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
      Data,
      false
    > & { onSubmitMeta: Data },
  ): TenonOverlayForm<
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
    Data,
    Kind,
    false
  >;
  function useTenonOverlayForm<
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
    options: TenonOverlayFormOptions<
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
      undefined,
      false
    > & { onSubmitMeta?: undefined },
  ): TenonOverlayForm<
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
    undefined,
    Kind,
    false
  >;
  // The usual editable overlay comes last, so a failed call reports this overload's errors.
  function useTenonOverlayForm<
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
    options: TenonOverlayFormOptions<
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
      undefined,
      true
    > & { onSubmitMeta?: undefined },
  ): TenonOverlayForm<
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
    undefined,
    Kind,
    true
  >;
  // Native options take each render's wrapper, so an invocation always runs the latest business
  // callback; the metadata and error bindings reach attempts through useTenonForm's port.
  function useTenonOverlayForm<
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
  ) {
    const { onSubmit } = options;
    const form = useTenonForm<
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
    >({
      ...options,
      onSubmitMeta: options.onSubmitMeta,
      onSubmit: (submission) => runFormSubmit(onSubmit, submission),
    });
    registerOverlayForm(form, kind, onSubmit !== undefined);
    return form;
  }
  return useTenonOverlayForm;
}
