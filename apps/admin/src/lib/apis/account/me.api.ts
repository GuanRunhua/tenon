import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { clearAuditLogListCache } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { clearRoleListCache } from "#/lib/apis/role/get-role-list.api.ts";
import { clearUserListCache } from "#/lib/apis/user/get-user-list.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { orpcClient, orpcQuery } from "#/lib/instances/orpc.instance.ts";
import { clearTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { TENON_ERRORS, TenonCommunicationException, TenonRemoteException } from "@tenon/exceptions";

import { clearAccountSessionsCache } from "./get-sessions.api.ts";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;
type AccountRefresh = { promise: Promise<void>; isQueued: boolean };
// Request coordination belongs to the existing account Query identity, never a second permission store.
const ACCOUNT_REFRESHES = new WeakMap<object, AccountRefresh>();
const ACCOUNT_READ_GENERATIONS = new WeakMap<object, object>();

// Password rotation retires requests without replacing the Query identity used by tabs/appearance.
function getAccountReadGeneration(identity: object) {
  let generation = ACCOUNT_READ_GENERATIONS.get(identity);
  if (!generation) {
    generation = {};
    ACCOUNT_READ_GENERATIONS.set(identity, generation);
  }
  return generation;
}

// A profile ACK owns name only; newer preferences and grants retain their existing owners.
export function confirmAccountProfile(queryClient: QueryClient, account: Account) {
  const identity = getAccountCacheIdentity(queryClient);
  const current = getCachedAccount(queryClient);
  if (!identity || !current || current.id !== account.id) {
    return;
  }
  setCachedAccount(queryClient, { ...current, name: account.name });
}

// Old-cookie reads must not expire a successfully rotated session; leave the mounted account intact.
export function retireCurrentAccountReads(queryClient: QueryClient) {
  const identity = getAccountCacheIdentity(queryClient);
  if (!identity) {
    return;
  }
  ACCOUNT_READ_GENERATIONS.set(identity, {});
  ACCOUNT_REFRESHES.delete(identity);
  void queryClient.cancelQueries({ queryKey: meQueryOptions.queryKey }, { revert: false });
}

// Layout navigation reuses the snapshot; explicit foreground/mutation refreshes replace it.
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
export function setCachedAccount(queryClient: QueryClient, account: Account) {
  queryClient.setQueryData(orpcQuery.account.me.queryKey(), account);
}

// Concurrent triggers share a read; a committed write queues one read after an older in-flight read.
export function refreshCurrentAccount(
  queryClient: QueryClient,
  { afterMutation = false }: { afterMutation?: boolean } = {},
): Promise<void> {
  const identity = getAccountCacheIdentity(queryClient);
  const account = getCachedAccount(queryClient);
  if (!identity || !account || account.isPasswordSetupRequired) {
    return Promise.resolve();
  }
  const pending = ACCOUNT_REFRESHES.get(identity);
  if (pending) {
    pending.isQueued ||= afterMutation;
    return pending.promise;
  }
  const refresh: AccountRefresh = { promise: Promise.resolve(), isQueued: false };
  // Registered before the read and removed in the final queue check's turn, so a later write never
  // queues onto a finished read.
  ACCOUNT_REFRESHES.set(identity, refresh);
  refresh.promise = (async () => {
    try {
      do {
        refresh.isQueued = false;
        try {
          await queryClient.query({
            ...meQueryOptions,
            staleTime: 0,
            networkMode: "always",
            queryFn: async ({ signal }) => {
              const original = getCachedAccount(queryClient);
              const generation = getAccountReadGeneration(identity);
              const originalUpdateCount = queryClient.getQueryState(
                meQueryOptions.queryKey,
              )?.dataUpdateCount;
              const isCurrentRead = () =>
                getAccountCacheIdentity(queryClient) === identity &&
                getAccountReadGeneration(identity) === generation;
              try {
                const fresh = await orpcClient.account.me(undefined, { signal });
                const current = getCachedAccount(queryClient);
                if (
                  !isCurrentRead() ||
                  !original ||
                  !current ||
                  current.id !== account.id ||
                  fresh.id !== account.id
                ) {
                  throw new TenonCommunicationException("cancelled");
                }
                // A read begun before a profile or preference ACK must not overwrite those newer
                // confirmed values; grants still come from this read.
                const hasNewerWrite =
                  queryClient.getQueryState(meQueryOptions.queryKey)?.dataUpdateCount !==
                  originalUpdateCount;
                return {
                  ...fresh,
                  name: hasNewerWrite ? current.name : fresh.name,
                  locale: hasNewerWrite ? current.locale : fresh.locale,
                  appearance: hasNewerWrite ? current.appearance : fresh.appearance,
                };
              } catch (error) {
                // Normalize obsolete failures before Query's global authentication recovery sees them.
                if (!isCurrentRead()) {
                  throw new TenonCommunicationException("cancelled", { cause: error });
                }
                throw error;
              }
            },
          });
        } catch (error) {
          if (!refresh.isQueued || getAccountCacheIdentity(queryClient) !== identity) {
            throw error;
          }
          // A post-commit read is still required when the preceding background read failed.
        }
      } while (refresh.isQueued && getAccountCacheIdentity(queryClient) === identity);
    } finally {
      if (ACCOUNT_REFRESHES.get(identity) === refresh) {
        ACCOUNT_REFRESHES.delete(identity);
      }
    }
  })();
  return refresh.promise;
}

// Identity is captured before the write; failed synchronization never turns it into a retryable write.
export async function refreshAccountAfterWrite<Output>(
  queryClient: QueryClient,
  write: () => Promise<Output>,
): Promise<Output> {
  const identity = getAccountCacheIdentity(queryClient);
  const output = await write();
  if (identity && getAccountCacheIdentity(queryClient) === identity) {
    void refreshCurrentAccount(queryClient, { afterMutation: true }).catch(() => {});
  }
  return output;
}

// Authentication transitions require a fresh account read on the next layout load.
export function removeCachedAccount(queryClient: QueryClient) {
  clearAccountSessionsCache(queryClient);
  clearUserListCache(queryClient);
  clearRoleListCache(queryClient);
  clearAuditLogListCache(queryClient);
  queryClient.removeQueries({ queryKey: orpcQuery.account.me.queryKey() });
  clearTabsCache();
  applyAccountAppearance(null);
}

// Preference callbacks compare this opaque identity across removal/recreation, including same-user relogin.
export function getAccountCacheIdentity(queryClient: QueryClient): object | undefined {
  return queryClient.getQueryCache().find({ queryKey: orpcQuery.account.me.queryKey() });
}
