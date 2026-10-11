import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";
import type { TenonErrorCode, ValidationIssue } from "@tenon/exceptions";

export type FormFieldError = ValidationIssue | TenonRemoteException;

// Bind only known controls; root and unknown paths stay visible with their error reference.
export function getFormErrors<Fields extends Record<string, FormFieldError[]>>(
  error: unknown,
  fields: Fields,
  bindings: Partial<Record<TenonErrorCode, keyof Fields>> = {},
) {
  let formError = error;
  if (error instanceof TenonRemoteException) {
    const boundField = bindings[error.code];
    if (boundField !== undefined) {
      fields[boundField]?.push(error);
      formError = undefined;
    } else if (error.code === TENON_ERRORS.BAD_REQUEST.code) {
      const data = TENON_ERRORS.BAD_REQUEST.data.safeParse(error.data);
      if (data.success && data.data.issues.length > 0) {
        let hasUnboundIssue = false;
        for (const issue of data.data.issues) {
          const path =
            issue.path.length > 0 &&
            issue.path.every((segment) => typeof segment === "string" && segment.length > 0)
              ? issue.path.join(".")
              : undefined;
          const field = Object.keys(fields).find((name) => name === path);
          if (field !== undefined) {
            fields[field]?.push(issue);
          } else {
            hasUnboundIssue = true;
          }
        }
        if (!hasUnboundIssue) {
          formError = undefined;
        }
      }
    }
  }
  return { fields, formError };
}
