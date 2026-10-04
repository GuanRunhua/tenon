import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// A successful password change runs the caller's transition without repeating the acknowledged write.
export function useResetPassword(options: { onSuccess?: () => Promise<void> } = {}) {
  return useMutation({
    mutationFn: async (value: { newPassword: string; token: string | undefined }) => {
      await authClient.resetPassword(value, AUTH_FETCH_OPTIONS);
    },
    onSuccess: () => options.onSuccess?.(),
  });
}
