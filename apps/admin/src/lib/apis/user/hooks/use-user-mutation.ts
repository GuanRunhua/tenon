import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { MutationKey } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { getAccountCacheIdentity } from "#/lib/apis/account/me.api.ts";
import { invalidateUserLists } from "#/lib/apis/user/get-user-list.api.ts";
import type { TenonClientError } from "#/lib/types/orpc-client.types.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

type UserWriteOutput = { userId: string };

// Query tracks only the result Promise: raw credentials and caller callbacks never enter its state/options.
export function useUserMutation<Input>(
  options: { mutationKey?: MutationKey },
  request: (input: Input, options: { signal: AbortSignal }) => Promise<UserWriteOutput>,
) {
  const queryClient = useQueryClient();
  const controllers = useRef(new Set<AbortController>());
  useEffect(() => {
    const active = controllers.current;
    return () => {
      for (const controller of active) {
        controller.abort();
      }
      active.clear();
    };
  }, []);
  const {
    mutate: _mutate,
    mutateAsync: track,
    ...state
  } = useMutation<UserWriteOutput, TenonClientError, Promise<UserWriteOutput>>({
    mutationKey: options.mutationKey,
    mutationFn: (result) => result,
    networkMode: "always",
    retry: false,
    gcTime: 0,
  });
  // Acknowledgement belongs to the caller before any cache refresh; a failed read cannot repeat the write.
  async function mutateAsync(input: Input, acknowledge?: (output: UserWriteOutput) => void) {
    const identity = getAccountCacheIdentity(queryClient);
    const controller = new AbortController();
    controllers.current.add(controller);
    const ownsSession = () =>
      Boolean(identity && getAccountCacheIdentity(queryClient) === identity);
    const result = ownsSession()
      ? request(input, { signal: controller.signal }).then(
          (output) => {
            if (!ownsSession()) {
              throw new TenonCommunicationException("cancelled");
            }
            return output;
          },
          (error: unknown) => {
            if (!ownsSession()) {
              throw new TenonCommunicationException("cancelled", { cause: error });
            }
            throw error;
          },
        )
      : Promise.reject(new TenonCommunicationException("cancelled"));
    let hasAcknowledged = false;
    try {
      const output = await track(result);
      hasAcknowledged = true;
      try {
        acknowledge?.(output);
      } finally {
        if (ownsSession()) {
          await invalidateUserLists(queryClient);
        }
      }
      return output;
    } catch (error) {
      // Rejected immediate actions and state conflicts both need the current list, without changing its URL.
      if (!hasAcknowledged && ownsSession()) {
        await invalidateUserLists(queryClient);
      }
      throw error;
    } finally {
      controllers.current.delete(controller);
    }
  }
  return { ...state, mutateAsync };
}
