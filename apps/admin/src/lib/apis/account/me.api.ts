import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { clearRoleListCache } from "#/lib/apis/role/get-role-list.api.ts";
import { clearUserListCache } from "#/lib/apis/user/get-user-list.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { clearTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

// Static cached data is reused until an authentication action removes or replaces it.
export const meQueryOptions = queryOptions({
  ...orpcQuery.account.me.queryOptions(),
  staleTime: "static",
  // Layout reads have no mounted observer; retain the session snapshot until explicit auth removal.
  gcTime: Infinity,
});

// Only an explicit unauthenticated server response becomes guest context; other failures stay visible.
export async function loadCurrentAccount(queryClient: QueryClient) {
  return queryClient.query(meQueryOptions).catch((error: unknown) => {
    if (error instanceof TenonRemoteException && error.code === TENON_ERRORS.UNAUTHORIZED.code) {
      return null;
    }
    throw error;
  });
}

// Session recovery reads the same account cache as layout loading.
export function getCachedAccount(queryClient: QueryClient) {
  return queryClient.getQueryData(orpcQuery.account.me.queryKey());
}

// Replace the static account snapshot after a confirmed preference write.
export function setCachedAccount(
  queryClient: QueryClient,
  account: Awaited<ReturnType<typeof orpcClient.account.me>>,
) {
  queryClient.setQueryData(orpcQuery.account.me.queryKey(), account);
}

// Authentication transitions require a fresh account read on the next layout load.
export function removeCachedAccount(queryClient: QueryClient) {
  clearUserListCache(queryClient);
  clearRoleListCache(queryClient);
  queryClient.removeQueries({ queryKey: orpcQuery.account.me.queryKey() });
  clearTabsCache();
  applyAccountAppearance(null);
}

// Preference callbacks compare this opaque identity across removal/recreation, including same-user relogin.
export function getAccountCacheIdentity(queryClient: QueryClient): object | undefined {
  return queryClient.getQueryCache().find({ queryKey: orpcQuery.account.me.queryKey() });
}
