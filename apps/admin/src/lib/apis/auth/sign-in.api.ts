import { useMutation, useQueryClient } from "@tanstack/react-query";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// Normalize native Auth failures, then refresh the account only after sign-in is acknowledged.
export function useSignIn(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (value: { email: string; password: string }) => {
      await authClient.signIn.email(value, AUTH_FETCH_OPTIONS);
    },
    // A disabled account's sign-in failure belongs to the form, not to session recovery.
    meta: { sessionRecovery: false },
    // The application layout loads the new account and sends a pending one to password setup.
    onSuccess: async () => {
      removeCachedAccount(queryClient);
      await options.onSuccess?.();
    },
  });
}
