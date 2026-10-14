import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationKey } from "@tanstack/react-query";
import { useRef } from "react";

import {
  getAccountCacheIdentity,
  getCachedAccount,
  setCachedAccount,
} from "#/lib/apis/account/me.api.ts";
import { ACCOUNT_PREFERENCES_MUTATION_SCOPE } from "#/lib/constants/account-preferences.constants.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type PreferenceMutationOptions<Input> = {
  mutationKey: MutationKey | undefined;
  request: (input: Input) => Promise<Account>;
};
type PreferenceOrigin = { identity: object | undefined; accountId: string | undefined };

// Both account preference operations serialize complete responses and keep queued writes in their original session.
export function usePreferenceMutation<Input>({
  mutationKey,
  request,
}: PreferenceMutationOptions<Input>) {
  const queryClient = useQueryClient();
  const origins = useRef(new WeakMap<object, object | undefined>());
  return useMutation<Account, TenonClientError, Input, PreferenceOrigin>({
    mutationKey,
    scope: ACCOUNT_PREFERENCES_MUTATION_SCOPE,
    // Surface offline failures now; reconnect must not silently send a deferred write.
    networkMode: "always",
    onMutate: (_input, context) => {
      const identity = getAccountCacheIdentity(queryClient);
      origins.current.set(context, identity);
      return { identity, accountId: getCachedAccount(queryClient)?.id };
    },
    onSuccess: (account, _input, source) => {
      if (
        source?.identity &&
        getAccountCacheIdentity(queryClient) === source.identity &&
        getCachedAccount(queryClient)?.id === source.accountId &&
        account.id === source.accountId
      ) {
        const current = getCachedAccount(queryClient);
        // Preference ACKs own preferences; a newer access read remains the privilege authority.
        setCachedAccount(queryClient, {
          ...account,
          name: current?.name ?? account.name,
          lastSignInAt: current ? current.lastSignInAt : account.lastSignInAt,
          permissions: current?.permissions ?? account.permissions,
          isSuperAdmin: current?.isSuperAdmin ?? account.isSuperAdmin,
          isPasswordSetupRequired:
            current?.isPasswordSetupRequired ?? account.isPasswordSetupRequired,
        });
      }
    },
    mutationFn: async (input, context) => {
      const origin = origins.current.get(context);
      // A request can leave the shared scope after sign-out or a same-user login with a new cache identity.
      if (!origin || getAccountCacheIdentity(queryClient) !== origin) {
        throw new TenonCommunicationException("cancelled");
      }
      try {
        return await request(input);
      } catch (error) {
        // Global mutation recovery runs before local callbacks; an old 401 must not expire a new login.
        if (getAccountCacheIdentity(queryClient) !== origin) {
          throw new TenonCommunicationException("cancelled", { cause: error });
        }
        throw error;
      }
    },
  });
}
