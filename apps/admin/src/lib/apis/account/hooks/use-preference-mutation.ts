import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationKey } from "@tanstack/react-query";

import { getCachedAccount, setAcknowledgedAccount } from "#/lib/apis/account/me.api.ts";
import { ACCOUNT_MUTATION_SCOPE } from "#/lib/constants/account.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientContext, TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { writeDemoPreferences } from "#/lib/utils/demo-preferences.util.ts";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type PreferenceMutationOptions<Input> = {
  mutationKey: MutationKey | undefined;
  request: (input: Input, options: { context: TenonClientContext }) => Promise<Account>;
  getLocalPatch: (
    input: Input,
    account: Account,
  ) => Partial<Pick<Account, "locale" | "preferences">>;
};

// Both account preference operations queue with every account self-write and publish each complete
// ACK; a session end is a page load, which discards queued and late writes with the page.
export function usePreferenceMutation<Input>({
  mutationKey,
  request,
  getLocalPatch,
}: PreferenceMutationOptions<Input>) {
  const queryClient = useQueryClient();
  return useMutation<Account, TenonClientError, Input>({
    mutationKey,
    scope: ACCOUNT_MUTATION_SCOPE,
    // Surface offline failures now; reconnect must not silently send a deferred write.
    networkMode: "always",
    mutationFn: async (input) => {
      if (!isDemoMode()) {
        return request(input, { context: { idempotencyKey: crypto.randomUUID() } });
      }
      const account = getCachedAccount(queryClient);
      if (!account) {
        throw new Error("No active account for this preference change");
      }
      const patch = getLocalPatch(input, account);
      writeDemoPreferences(patch);
      return { ...account, ...patch };
    },
    retry: false,
    onSuccess: (account) => setAcknowledgedAccount(queryClient, account),
  });
}
