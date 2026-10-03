import { useMutation, useQueryClient } from "@tanstack/react-query";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";

export function useSignIn(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: { email: string; password: string }) => {
      const { error } = await authClient.signIn.email(value);
      if (error) {
        throw error;
      }
    },
    // The application layout loads the new account and sends a pending one to password setup.
    onSuccess: async () => {
      removeCachedAccount(queryClient);
      await options.onSuccess?.();
    },
  });
}
