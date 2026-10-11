import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import {
  getAccountCacheIdentity,
  getCachedAccount,
  refreshCurrentAccount,
} from "#/lib/apis/account/me.api.ts";

const PERMISSION_REFRESH_INTERVAL_MS = 60_000;

// Existing cache data drives routing only when grants/state change, preserving ordinary layout/form state.
export function usePermissionSync() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { me } = useRouteContext({ from: "/_app" });
  const subscribe = useCallback(
    (notify: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(notify)),
    [queryClient],
  );
  const account = useSyncExternalStore(
    subscribe,
    () => getCachedAccount(queryClient),
    () => getCachedAccount(queryClient),
  );
  const identity = getAccountCacheIdentity(queryClient);
  const accountId = account?.id;
  const isPasswordSetupRequired = account?.isPasswordSetupRequired;
  useEffect(() => {
    if (
      account &&
      (account.id !== me.id ||
        account.isSuperAdmin !== me.isSuperAdmin ||
        account.isPasswordSetupRequired !== me.isPasswordSetupRequired ||
        account.permissions.length !== me.permissions.length ||
        account.permissions.some((permission) => !me.permissions.includes(permission)))
    ) {
      // Navigation and error presentation remain Router-owned; a failed retry keeps cached data intact.
      void router.invalidate().catch(() => {});
    }
  }, [account, me, router]);
  useEffect(() => {
    if (!identity || !accountId || isPasswordSetupRequired) {
      return;
    }
    let interval: ReturnType<typeof setInterval> | undefined;
    // Query owns failures and authentication recovery; background failure never repeats a write.
    function refresh() {
      if (
        document.visibilityState === "visible" &&
        getAccountCacheIdentity(queryClient) === identity
      ) {
        void refreshCurrentAccount(queryClient).catch(() => {});
      }
    }
    function updateVisibility() {
      clearInterval(interval);
      interval = undefined;
      if (document.visibilityState === "visible") {
        refresh();
        interval = setInterval(refresh, PERMISSION_REFRESH_INTERVAL_MS);
      }
    }
    // First mount already has a fresh layout snapshot; only subsequent returns trigger an immediate read.
    if (document.visibilityState === "visible") {
      interval = setInterval(refresh, PERMISSION_REFRESH_INTERVAL_MS);
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, [identity, queryClient, accountId, isPasswordSetupRequired]);
}
