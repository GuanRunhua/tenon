import type { FormAsyncValidateOrFn, FormValidateOrFn } from "@tanstack/react-form";

import { useTenonForm } from "#/components/tenon/tenon-form/hooks/use-tenon-form.ts";
import type { TenonFormOptions } from "#/components/tenon/tenon-form/types/tenon-form-feedback.types.ts";
import { findManagedInvocation } from "#/components/tenon/tenon-form/utils/server-feedback.util.ts";

import type {
  TenonOverlayForm,
  TenonOverlayFormOptions,
  TenonOverlayKind,
  TenonOverlayOutcome,
} from "../types/tenon-overlay-form.types.ts";
import { findOverlayForm, registerOverlayForm } from "../utils/overlay-form-registry.util.ts";

// The parts of one native onSubmit invocation the outcome record reads.
type OverlaySubmission = {
  formApi: { store: object; state: { submissionAttempts: number } };
  meta: { reportFailure: (error: unknown) => void };
};

// Runs the business onSubmit for one native invocation and records how it ended under that native
// attempt. A thrown failure goes to the invocation's own reporter: a managed attempt captures it,
// while a raw native call's default reporter rethrows it, so native rejection stays native.
async function runOverlaySubmit<Submission extends OverlaySubmission>(
  onSubmit: ((submission: Submission) => unknown) | undefined,
  submission: Submission,
): Promise<void> {
  // The hook registered the form while rendering it, before any submission could start.
  const registration = findOverlayForm(submission.formApi);
  if (!registration) {
    throw new Error("Tenon overlay form registration is missing");
  }
  // Native counts its attempt before validating, so this still names the attempt that got here.
  const submissionAttempt = submission.formApi.state.submissionAttempts;
  const invocation = findManagedInvocation(submission.meta);
  let outcome: TenonOverlayOutcome;
  try {
    outcome = (await onSubmit?.(submission)) === false ? "kept-open" : "completed";
  } catch (error) {
    try {
      submission.meta.reportFailure(error);
    } catch (escaped) {
      registration.outcomes.record(submissionAttempt, "escaped");
      throw escaped;
    }
    outcome = "captured-failure";
  }
  // A retired attempt's result is dropped, as its late failure is. enter() is the managed attempt's
  // own liveness check, which its reporter uses too; this attempt has already entered.
  if (invocation && !invocation.enter()) {
    return;
  }
  // A failure business code reported itself keeps the overlay open whatever it returned.
  registration.outcomes.record(
    submissionAttempt,
    invocation?.hasCapturedFailure() ? "captured-failure" : outcome,
  );
}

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
      onSubmit: (submission) => runOverlaySubmit(onSubmit, submission),
    });
    registerOverlayForm(form, kind, onSubmit !== undefined);
    return form;
  }
  return useTenonOverlayForm;
}
