import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { getAccountCacheIdentity, getCachedAccount } from "#/lib/apis/account/me.api.ts";

// Presentation consumes the existing account Query; name changes need no route invalidation.
export function useCurrentAccount() {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (notify: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(notify)),
    [queryClient],
  );
  const account = useSyncExternalStore(
    subscribe,
    () => getCachedAccount(queryClient),
    () => getCachedAccount(queryClient),
  );
  return { account, identity: getAccountCacheIdentity(queryClient) };
}
