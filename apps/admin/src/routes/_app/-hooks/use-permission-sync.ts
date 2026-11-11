import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { leaveSession, meQueryOptions } from "#/lib/apis/account/me.api.ts";

const PERMISSION_REFRESH_INTERVAL_MS = 60_000;

// Existing cache data drives routing only when grants/state change, preserving ordinary layout/form state.
export function usePermissionSync() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const me = useRouteContext({ from: "/_app", select: (context) => context.me });
  // The layout has just read the account, so mounting reads nothing. Query rereads on return to a
  // visible page and every minute while visible, and owns failures and authentication recovery.
  // A session end removes the account before its page load; reading it again would only fail.
  const { data: account } = useQuery({
    ...meQueryOptions,
    enabled: (query) => query.state.data !== undefined,
    refetchInterval: PERMISSION_REFRESH_INTERVAL_MS,
    refetchOnMount: false,
  });
  useEffect(() => {
    if (!account) {
      return;
    }
    if (account.id !== me.id) {
      // Another tab signed a different account in on the shared cookie; a page load keeps this
      // layout's tabs, drafts and pending work from acting for it.
      leaveSession(queryClient, router.state.location.href);
      return;
    }
    if (
      account.isSuperAdmin !== me.isSuperAdmin ||
      account.isPasswordSetupRequired !== me.isPasswordSetupRequired ||
      account.permissions.length !== me.permissions.length ||
      account.permissions.some((permission) => !me.permissions.includes(permission))
    ) {
      // Navigation and error presentation remain Router-owned; a failed retry keeps cached data intact.
      void router.invalidate().catch(() => {});
    }
  }, [account, me, queryClient, router]);
}
