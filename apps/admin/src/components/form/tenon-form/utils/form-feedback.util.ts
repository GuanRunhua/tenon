import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";

type TranslateFeedback = Parameters<typeof getFieldErrorMessage>[1] &
  Parameters<typeof getErrorMessage>[1];

// Only authored native validator strings are literal; schema/server diagnostics stay translated.
export function getTenonFieldFeedback(errorMap: unknown, translate: TranslateFeedback): string[] {
  if (!errorMap || typeof errorMap !== "object") {
    return [];
  }
  const messages = new Set<string>();
  for (const [slot, errors] of Object.entries(errorMap)) {
    for (const error of Array.isArray(errors) ? errors : [errors]) {
      if (error === undefined || error === null || error === false) {
        continue;
      }
      let message: string | undefined;
      if (typeof error === "string" && slot !== "onServer") {
        message = error;
      } else if (error instanceof TenonRemoteException) {
        message = getErrorMessage(error, translate, "write");
      } else {
        message = getFieldErrorMessage([error], translate);
      }
      if (message) {
        messages.add(message);
      }
    }
  }
  return [...messages];
}
