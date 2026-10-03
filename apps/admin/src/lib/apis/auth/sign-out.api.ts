import { useMutation, useQueryClient } from "@tanstack/react-query";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";

export async function signOut() {
  const { error } = await authClient.signOut();
  if (error) {
    throw error;
  }
}

export function useSignOut(options: { onSuccess?: () => Promise<void> } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    // A static account query does not refetch; remove it so the guest layout loads signed out.
    // Browser language memory stays, so sign-in keeps the language used before sign-out.
    onSuccess: async () => {
      removeCachedAccount(queryClient);
      await options.onSuccess?.();
    },
  });
}
