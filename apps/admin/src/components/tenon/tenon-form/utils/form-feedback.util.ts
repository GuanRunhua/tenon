import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";

type TranslateFeedback = Parameters<typeof getFieldErrorMessage>[1] &
  Parameters<typeof getErrorMessage>[1];

// Only authored native validator strings are literal; schema/server diagnostics stay translated.
export function getTenonFieldFeedback(errorMap: unknown, translate: TranslateFeedback): string[] {
  const messages = new Set<string>();
  for (const [slot, error] of readErrorMap(errorMap)) {
    const message =
      typeof error === "string" && slot !== "onServer"
        ? error
        : getStructuredMessage(error, translate);
    if (message) {
      messages.add(message);
    }
  }
  return [...messages];
}

// The displayable entries of a native error map, untranslated, for custom field renderers.
export function getTenonFieldErrors(errorMap: unknown): unknown[] {
  return readErrorMap(errorMap).map(([, error]) => error);
}

// Server field issues are never authored text: validation issues use rule copy and semantic
// errors their registry copy.
export function getTenonServerFeedback(
  errors: readonly unknown[],
  translate: TranslateFeedback,
): string[] {
  const messages = new Set<string>();
  for (const error of errors) {
    const message = getStructuredMessage(error, translate);
    if (message) {
      messages.add(message);
    }
  }
  return [...messages];
}

function getStructuredMessage(error: unknown, translate: TranslateFeedback) {
  return error instanceof TenonRemoteException
    ? getErrorMessage(error, translate, "write")
    : getFieldErrorMessage([error], translate);
}

// Flattens every slot in order, skipping the empty values native validators return when passing.
function readErrorMap(errorMap: unknown): [string, unknown][] {
  if (!errorMap || typeof errorMap !== "object") {
    return [];
  }
  const entries: [string, unknown][] = [];
  for (const [slot, errors] of Object.entries(errorMap)) {
    for (const error of Array.isArray(errors) ? errors : [errors]) {
      if (error !== undefined && error !== null && error !== false) {
        entries.push([slot, error]);
      }
    }
  }
  return entries;
}
