import { useSelector } from "@tanstack/react-form";
import { useCallback, useMemo } from "react";

import { getFormSubmissionModule } from "../factories/form-submission.factory.ts";
import type { TenonFormInstance } from "../tenon-form.tsx";
import { useServerFeedback } from "./use-server-feedback.ts";

// A rendered native field: its name and the errors its native validators currently report.
type NativeField = { name: string; state: { meta: { errors: readonly unknown[] } } };

// Managed feedback for a native form rendered without TenonForm, such as an inline page form. It
// owns the form's server-feedback lifecycle while mounted and gives the page managed submit/reset
// and the errors to show. Acknowledgement, locks and recovery stay with the page.
export function useTenonFormFeedback<Model>(form: TenonFormInstance<Model>) {
  const serverFeedback = useServerFeedback(form);
  const { fields, formErrors: captured } = useSelector(serverFeedback);
  const formErrors = useMemo(() => captured.map(toDisplayableError), [captured]);
  // A managed form's attempt clears prior feedback before native validation and carries its own
  // metadata, from the latest committed options, through it; a plain native form submits unchanged.
  // The result follows the form-submission contract; acknowledgement stays with the page.
  const submit = useCallback(() => getFormSubmissionModule(form).start(), [form]);
  // A real reset or discard retires late continuations and their feedback, even for equal values.
  const reset = useCallback(
    (values?: Model) => {
      serverFeedback.retire();
      form.reset(values);
    },
    [form, serverFeedback],
  );
  // The field's native errors, then its applicable server issues, untranslated.
  function getFieldErrors(field: NativeField): readonly unknown[] {
    const server = fields.get(field.name);
    return server ? [...field.state.meta.errors, ...server] : field.state.meta.errors;
  }
  return { submit, reset, getFieldErrors, formErrors };
}

// A page's form message shows only a present error, so a captured value without one, such as a
// rejected undefined, becomes a plain local error. The write-copy helpers the summary uses give
// both the same generic message.
function toDisplayableError(error: unknown) {
  return error || new Error("Submission failed without an error value");
}
