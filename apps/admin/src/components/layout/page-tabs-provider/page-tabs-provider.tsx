import { notifyManager } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useCallback, useState, useSyncExternalStore } from "react";

import { getAccountCacheIdentity } from "#/lib/apis/account/me.api.ts";

import { PageTabsSession } from "./page-tabs-session.tsx";

type PageTabsProviderProps = { children: ReactNode };

// A new account Query is a new session even for the same account; preference updates retain this
// owner. Sign-out only removes the Query while the layout is leaving: the old store already refuses
// every action, so the layout is not remounted just to show an empty session on its way out.
export function PageTabsProvider({ children }: PageTabsProviderProps) {
  const router = useRouter();
  const { queryClient } = router.options.context;
  const { me } = useRouteContext({ from: "/_app" });
  const subscribe = useCallback(
    // Match Query's React subscriptions: observers can notify the cache while a child renders.
    (notify: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(notify)),
    [queryClient],
  );
  const identity = useSyncExternalStore(
    subscribe,
    () => getAccountCacheIdentity(queryClient),
    () => getAccountCacheIdentity(queryClient),
  );
  const [owner, setOwner] = useState({ identity, accountId: me.id, generation: 0 });
  if (identity !== undefined && (owner.identity !== identity || owner.accountId !== me.id)) {
    setOwner({ identity, accountId: me.id, generation: owner.generation + 1 });
  }
  return <PageTabsSession key={owner.generation}>{children}</PageTabsSession>;
}
