import { useMutation, useQueryClient } from "@tanstack/react-query";

import { removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// Share the same native Auth boundary between the sign-out action and central session recovery.
export async function signOut() {
  await authClient.signOut({}, AUTH_FETCH_OPTIONS);
}

// Clear authenticated account data after acknowledgement, while allowing the caller to finish navigation.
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
