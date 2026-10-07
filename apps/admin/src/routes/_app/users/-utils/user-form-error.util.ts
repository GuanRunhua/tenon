import type { TFunction } from "i18next";

import { getErrorMessage, getFieldErrorMessage } from "#/lib/utils/error-message.util.ts";
import { TenonRemoteException } from "@tenon/exceptions";
// User email conflicts use their registry copy; local schema issues retain field-rule wording.
export function getUserFieldError(
  errors: readonly unknown[],
  translate: TFunction<["user", "common"]>,
) {
  return errors[0] instanceof TenonRemoteException
    ? getErrorMessage(errors[0], translate)
    : getFieldErrorMessage(errors, translate);
}
