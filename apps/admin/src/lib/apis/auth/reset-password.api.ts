import { useMutation } from "@tanstack/react-query";

import { authClient } from "#/lib/instances/auth.instance.ts";

export function useResetPassword(options: { onSuccess?: () => Promise<void> } = {}) {
  return useMutation({
    mutationFn: async (value: { newPassword: string; token: string | undefined }) => {
      const { error } = await authClient.resetPassword(value);
      if (error) {
        throw error;
      }
    },
    onSuccess: () => options.onSuccess?.(),
  });
}
