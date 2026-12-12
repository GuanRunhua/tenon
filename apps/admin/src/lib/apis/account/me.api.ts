import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";

import { clearAuditLogListCache } from "#/lib/apis/audit-log/get-audit-log-list.api.ts";
import { clearAuditTargetCache } from "#/lib/apis/audit-log/get-audit-target.api.ts";
import { clearEmailMessageListCache } from "#/lib/apis/email/get-email-message-list.api.ts";
import { clearEmailTemplateListCache } from "#/lib/apis/email/get-email-template-list.api.ts";
import { clearEmailTemplatePreviewCache } from "#/lib/apis/email/get-email-template-preview.api.ts";
import { clearEmailTemplateCache } from "#/lib/apis/email/get-email-template.api.ts";
import { clearRoleListCache } from "#/lib/apis/role/get-role-list.api.ts";
import { clearUserListCache } from "#/lib/apis/user/get-user-list.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import { orpcQuery } from "#/lib/instances/orpc.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { isDemoMode } from "#/lib/utils/demo-mode.util.ts";
import { readDemoPreferences } from "#/lib/utils/demo-preferences.util.ts";
import { startPageLoad } from "#/lib/utils/page-load.util.ts";
import { clearTabsCache } from "#/lib/utils/tabs-storage.util.ts";
import { TENON_ERRORS, TenonRemoteException } from "@tenon/exceptions";

import { clearPasskeysCache } from "./get-passkeys.api.ts";
import { clearSecurityActivityCache } from "./get-security-activity.api.ts";
import { clearAccountSessionsCache } from "./get-sessions.api.ts";
import { clearTwoFactorStatusCache } from "./get-two-factor-status.api.ts";
import { getCachedAccount } from "./utils/cached-account.util.ts";

export { getCachedAccount } from "./utils/cached-account.util.ts";

type Account = Awaited<ReturnType<typeof orpcClient.account.me>>;

// The signed-in layout observes this Query, so invalidation and focus reads refresh it.
const accountQuery = orpcQuery.account.me.queryOptions();
export const meQueryOptions = queryOptions({
  ...accountQuery,
  queryFn: async (context) => {
    const account = await accountQuery.queryFn(context);
    const local = isDemoMode() ? readDemoPreferences() : undefined;
    return local
      ? {
          ...account,
          locale: local.locale ?? account.locale,
          preferences: local.preferences ?? account.preferences,
        }
      : account;
  },
  // The guest layout has no observer; retain the session snapshot until explicit auth removal.
  gcTime: Infinity,
});

// Layout navigation reuses the snapshot; only an explicit unauthenticated server response becomes
// guest context, and other failures stay visible.
export async function loadCurrentAccount(queryClient: QueryClient) {
  return queryClient.query({ ...meQueryOptions, staleTime: "static" }).catch((error: unknown) => {
    if (error instanceof TenonRemoteException && error.code === TENON_ERRORS.UNAUTHORIZED.code) {
      return null;
    }
    throw error;
  });
}

// Replace the cached account snapshot.
export function setCachedAccount(queryClient: QueryClient, account: Account) {
  queryClient.setQueryData(orpcQuery.account.me.queryKey(), account);
}

// A self-write ACK is the complete account computed at commit, grants included. Cancelling first
// discards any read begun before it, so an older reply cannot replace the ACK. Only a cached account
// is replaced: an ACK arriving after a session end removed it must not refill the cache during unload.
export async function setAcknowledgedAccount(queryClient: QueryClient, account: Account) {
  await queryClient.cancelQueries({ queryKey: meQueryOptions.queryKey });
  if (getCachedAccount(queryClient)) {
    setCachedAccount(queryClient, account);
  }
}

// A committed write that can change the caller's grants or name rereads the observed account. The
// read replaces any older one in flight, and its failure never fails or repeats the write.
export function invalidateCurrentAccount(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: meQueryOptions.queryKey });
}

// Authentication transitions require a fresh account read on the next layout load.
export function clearSessionState(queryClient: QueryClient) {
  clearTwoFactorStatusCache(queryClient);
  clearPasskeysCache(queryClient);
  clearSecurityActivityCache(queryClient);
  clearAccountSessionsCache(queryClient);
  clearUserListCache(queryClient);
  clearRoleListCache(queryClient);
  clearAuditLogListCache(queryClient);
  clearAuditTargetCache(queryClient);
  clearEmailMessageListCache(queryClient);
  clearEmailTemplateListCache(queryClient);
  clearEmailTemplateCache(queryClient);
  clearEmailTemplatePreviewCache(queryClient);
  queryClient.removeQueries({ queryKey: orpcQuery.account.me.queryKey() });
  clearTabsCache();
  applyAccountAppearance(null);
}

// Sign-out, expiry and a disabled account end with a full page load that discards the old session's
// in-flight work; only stored tabs and account appearance outlive it. Removing the account first
// means no draft owner sees a session left to protect, so the load raises no leave prompt.
export function leaveSession(queryClient: QueryClient, href: string) {
  clearTwoFactorStatusCache(queryClient);
  clearPasskeysCache(queryClient);
  clearSecurityActivityCache(queryClient);
  queryClient.removeQueries({ queryKey: orpcQuery.account.me.queryKey() });
  clearTabsCache();
  applyAccountAppearance(null);
  startPageLoad(href);
}
