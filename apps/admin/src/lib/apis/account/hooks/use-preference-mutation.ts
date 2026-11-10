import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationKey } from "@tanstack/react-query";

import { setAcknowledgedAccount } from "#/lib/apis/account/me.api.ts";
import { ACCOUNT_MUTATION_SCOPE } from "#/lib/constants/account.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientContext, TenonClientError } from "#/lib/types/orpc-client.types.ts";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type PreferenceMutationOptions<Input> = {
  mutationKey: MutationKey | undefined;
  request: (input: Input, options: { context: TenonClientContext }) => Promise<Account>;
};

// Both account preference operations queue with every account self-write and publish each complete
// ACK; a session end is a page load, which discards queued and late writes with the page.
export function usePreferenceMutation<Input>({
  mutationKey,
  request,
}: PreferenceMutationOptions<Input>) {
  const queryClient = useQueryClient();
  return useMutation<Account, TenonClientError, Input>({
    mutationKey,
    scope: ACCOUNT_MUTATION_SCOPE,
    // Surface offline failures now; reconnect must not silently send a deferred write.
    networkMode: "always",
    mutationFn: (input) => request(input, { context: { idempotencyKey: crypto.randomUUID() } }),
    retry: false,
    onSuccess: (account) => setAcknowledgedAccount(queryClient, account),
  });
}
