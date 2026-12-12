import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  useGetSignInOptions,
  invalidateSignInOptions,
} from "#/lib/apis/account/get-sign-in-options.api.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import type { User } from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";
// An unavailable email provider retires only this dialog's email choice; disabled users never receive administrator emails.
export function useUserEmailOption(status?: User["status"]) {
  const queryClient = useQueryClient();
  const options = useGetSignInOptions();
  const [isUnavailable, setIsUnavailable] = useState(false);
  return {
    canSendEmail:
      !isUnavailable &&
      status !== USER_STATUS.DISABLED &&
      (isDemoMode() || options.data?.canResetPassword === true),
    async handleError(error: unknown) {
      if (
        error instanceof TenonRemoteException &&
        error.code === TENON_ERRORS.EMAIL_UNAVAILABLE.code
      ) {
        setIsUnavailable(true);
        await invalidateSignInOptions(queryClient);
        return true;
      }
      return false;
    },
  };
}
