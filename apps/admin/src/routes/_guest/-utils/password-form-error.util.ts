import { NEW_PASSWORD_FIELDS } from "#/routes/_guest/-constants/new-password-form.constants.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";
import type { ValidationIssue } from "@tenon/exceptions";

// Bind only known controls; root or unknown paths remain visible at form level with their reference.
export function getPasswordFormErrors(error: unknown) {
  const fields: Record<
    (typeof NEW_PASSWORD_FIELDS)[number],
    (ValidationIssue | TenonRemoteException)[]
  > = { newPassword: [], confirmPassword: [] };
  let formError = error;
  if (error instanceof TenonRemoteException && error.code === TENON_ERRORS.PASSWORD_REUSED.code) {
    fields.newPassword.push(error);
    formError = undefined;
  } else if (
    error instanceof TenonRemoteException &&
    error.code === TENON_ERRORS.BAD_REQUEST.code
  ) {
    const data = TENON_ERRORS.BAD_REQUEST.data.safeParse(error.data);
    if (data.success && data.data.issues.length > 0) {
      let hasUnboundIssue = false;
      for (const issue of data.data.issues) {
        const field = NEW_PASSWORD_FIELDS.find(
          (name) => issue.path.length === 1 && issue.path[0] === name,
        );
        if (field) {
          fields[field].push(issue);
        } else {
          hasUnboundIssue = true;
        }
      }
      if (!hasUnboundIssue) {
        formError = undefined;
      }
    }
  }
  return { fields, formError };
}
