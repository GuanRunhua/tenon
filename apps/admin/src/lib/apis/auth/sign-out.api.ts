import { useMutation, useQueryClient } from "@tanstack/react-query";

import { leaveSession } from "#/lib/apis/account/me.api.ts";
import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// Share the same native Auth boundary between the sign-out action and central session recovery.
export async function signOut() {
  await authClient.signOut({}, AUTH_FETCH_OPTIONS);
}

// Only an acknowledged sign-out leaves the session; a failed one stays with its caller's feedback.
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    // Sign-in loads as a new page, so the guest layout reads the signed-out account afresh.
    // Browser language memory stays, so sign-in keeps the language used before sign-out.
    onSuccess: () => leaveSession(queryClient, "/sign-in"),
    // Offline, sign-out fails at once instead of ending the session later without notice.
    networkMode: "always",
  });
}
