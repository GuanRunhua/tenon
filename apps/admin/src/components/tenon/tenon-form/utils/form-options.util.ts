import type { FormAsyncValidateOrFn, FormOptions, FormValidateOrFn } from "@tanstack/react-form";

import type {
  TenonFormOptions,
  TenonManagedSubmitMeta,
} from "../types/tenon-form-feedback.types.ts";
import { findManagedInvocation } from "./server-feedback.util.ts";

// A raw native submission has no managed attempt to own feedback, so a report fails it the native
// way instead of being silently lost.
function rethrow(error: unknown): never {
  throw error;
}

// Kit-internal core of useTenonForm: real native options in which only onSubmit is wrapped and
// onSubmitMeta replaced. A managed attempt started by a semantic owner captures ordinary failures;
// a raw native call keeps native rejection, with the business value under data.
export function createManagedFormOptions<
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
): FormOptions<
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
  // The bindings reach the feedback source through useTenonForm's submit port, not native options.
  const { onSubmitMeta, errorFields, onSubmit, ...nativeOptions } = options;
  return {
    ...nativeOptions,
    onSubmitMeta: { data: onSubmitMeta, reportFailure: rethrow },
    onSubmit: async (submission) => {
      const invocation = findManagedInvocation(submission.meta);
      if (!invocation) {
        return onSubmit?.(submission);
      }
      // A reset, newer attempt or owner end during native validation retired this attempt.
      if (!invocation.enter()) {
        return undefined;
      }
      try {
        return await onSubmit?.(submission);
      } catch (error) {
        invocation.report(error);
        return undefined;
      }
    },
  };
}
