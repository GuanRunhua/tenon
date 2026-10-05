import { formOptions, revalidateLogic } from "@tanstack/react-form";

import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import { newPasswordFormSchema } from "#/routes/_guest/-schemas/new-password-form.schema.ts";
import { TENON_ERRORS, VALIDATION_RULES, validationIssueSchema } from "@tenon/exceptions";

export const NEW_PASSWORD_FIELDS = newPasswordFormSchema.keyof().options;

// A mismatch depends on both password fields; unrelated server constraints keep their own lifetime.
function hasMismatchIssue(error: unknown) {
  const issues: unknown[] = Array.isArray(error) ? error : [error];
  return issues.some((issue) => {
    const parsed = validationIssueSchema.safeParse(issue);
    return parsed.success && parsed.data.code === VALIDATION_RULES.PASSWORD_MISMATCH.code;
  });
}

// Reset and initial setup share validation and permanent invalidation of stale server field feedback.
export const NEW_PASSWORD_FORM_OPTIONS = formOptions({
  defaultValues: { newPassword: "", confirmPassword: "" },
  validationLogic: revalidateLogic(),
  validators: { onDynamic: newPasswordFormSchema },
  listeners: {
    onChange: ({ formApi, fieldApi }) => {
      const changed: unknown = fieldApi.name;
      for (const name of NEW_PASSWORD_FIELDS) {
        const meta = formApi.getFieldMeta(name);
        if (meta && (name === changed || hasMismatchIssue(meta.errorMap.onServer))) {
          formApi.setFieldMeta(name, (previous) => ({
            ...previous,
            errorMap: { ...previous.errorMap, onServer: undefined },
          }));
        }
      }
    },
  },
});

// Password reuse is a field error only in the two-field guest password form.
export function getPasswordFormErrors(error: unknown) {
  return getFormErrors(
    error,
    { newPassword: [], confirmPassword: [] },
    {
      [TENON_ERRORS.PASSWORD_REUSED.code]: "newPassword",
    },
  );
}
