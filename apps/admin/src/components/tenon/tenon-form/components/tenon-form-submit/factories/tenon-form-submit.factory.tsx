import { useSyncExternalStore } from "react";

import { getFormSubmissionModule } from "../../../factories/form-submission.factory.ts";
import type { TenonFormInstance } from "../../../tenon-form.tsx";
import { TenonFormSubmit as SubmitButton } from "../tenon-form-submit.tsx";
import type { TenonFormSubmitProps } from "../tenon-form-submit.tsx";

// Binds the submit button to a native form's submission module. useTenonFormFields calls it once per
// form, so the member keeps the identity the hook keys on that form.
export function createTenonFormSubmit<Model>(form: TenonFormInstance<Model>) {
  return function TenonFormSubmit({ isPending = false, ...props }: TenonFormSubmitProps) {
    const submission = getFormSubmissionModule(form);
    const isSubmitting = useSyncExternalStore(submission.subscribe, submission.isPending);
    return <SubmitButton {...props} isPending={isPending || isSubmitting} />;
  };
}
