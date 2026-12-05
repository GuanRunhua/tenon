import type { FormAsyncValidateOrFn, FormOptions, FormValidateOrFn } from "@tanstack/react-form";

import { isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

import { getFormSubmissionModule } from "../factories/form-submission.factory.ts";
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
        // Raw native calls start new actions; only managed attempts retain an unconfirmed key.
        return onSubmit?.({ ...submission, idempotencyKey: crypto.randomUUID() });
      }
      // A reset, feedback retirement or owner end during native validation retired this attempt.
      if (!invocation.enter()) {
        return undefined;
      }
      let result: unknown;
      try {
        result = await onSubmit?.({
          ...submission,
          idempotencyKey: getFormSubmissionModule(submission.formApi).idempotencyKey(),
        });
      } catch (error) {
        if (isUnconfirmedWrite(error) && invocation.enter()) {
          getFormSubmissionModule(submission.formApi).record("unconfirmed");
        }
        // A report that throws escapes, so the submission rejects.
        invocation.report(error);
        return undefined;
      }
      // Only a still-live attempt records its business outcome; a captured failure records none.
      if (invocation.enter()) {
        getFormSubmissionModule(submission.formApi).record(
          result === false ? "kept-open" : "completed",
        );
      }
      return result;
    },
  };
}
