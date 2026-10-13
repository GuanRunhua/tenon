import { getFormErrors } from "#/lib/utils/form-error.util.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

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
