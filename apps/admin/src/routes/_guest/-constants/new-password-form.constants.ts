import { formOptions, revalidateLogic } from "@tanstack/react-form";

import { newPasswordFormSchema } from "#/lib/schemas/new-password-form.schema.ts";

// Reset and initial setup share local validation; password setup owns its server feedback.
export const NEW_PASSWORD_FORM_OPTIONS = formOptions({
  defaultValues: { newPassword: "", confirmPassword: "" },
  validationLogic: revalidateLogic(),
  validators: { onDynamic: newPasswordFormSchema },
});
