import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useAddRoleMembers } from "#/lib/apis/role/add-role-members.api.ts";
import { useDeleteRole } from "#/lib/apis/role/delete-role.api.ts";
import { useRemoveRoleMember } from "#/lib/apis/role/remove-role-member.api.ts";
import { useRestoreRole } from "#/lib/apis/role/restore-role.api.ts";
import { useUndoDeleteRole } from "#/lib/apis/role/undo-delete-role.api.ts";
import { useUpdateRole } from "#/lib/apis/role/update-role.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { preferencesSchema } from "@tenon/contracts/schemas";

import {
  getCachedAccount,
  invalidateCurrentAccount,
  loadCurrentAccount,
  meQueryOptions,
  setCachedAccount,
} from "./me.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Reader",
  email: "reader@example.test",
  locale: "en",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [PERMISSION.USER.READ],
  preferences: preferencesSchema.parse({}),
};
const caches: QueryClient[] = [];
const subscriptions: (() => void)[] = [];
afterEach(() => {
  for (const unsubscribe of subscriptions.splice(0)) {
    unsubscribe();
  }
  for (const cache of caches.splice(0)) {
    cache.clear();
  }
  vi.restoreAllMocks();
});

// Seed the public Query cache rather than injecting an account into production request code.
function createCache() {
  const cache = createQueryClient({ onAuthError() {} });
  caches.push(cache);
  setCachedAccount(cache, ACCOUNT);
  return cache;
}

// The signed-in layout observes the account without reading on mount, so invalidation rereads it.
function observeAccount(cache: QueryClient) {
  const observer = new QueryObserver(cache, { ...meQueryOptions, refetchOnMount: false });
  subscriptions.push(observer.subscribe(() => {}));
  return observer;
}

// Render the real grant-changing hooks with their native MutationObservers.
function renderGrantWrites(cache: QueryClient) {
  const capture = vi.fn<(writes: (() => Promise<unknown>)[]) => void>();
  function Probe() {
    const update = useUpdateRole(),
      remove = useDeleteRole(),
      restore = useRestoreRole(),
      undoDelete = useUndoDeleteRole(),
      add = useAddRoleMembers(),
      removeMember = useRemoveRoleMember(),
      setRoles = useSetUserRoles(),
      updateUser = useUpdateUser();
    capture([
      () =>
        update.mutateAsync(
          {
            roleId: ACCOUNT.id,
            name: { en: "Readers", "zh-CN": null },
            permissions: [],
            version: 0,
          },
          crypto.randomUUID(),
        ),
      () => remove.mutateAsync({ roleId: ACCOUNT.id }, crypto.randomUUID()),
      () => restore.mutateAsync({ roleId: ACCOUNT.id }, crypto.randomUUID()),
      () => undoDelete.mutateAsync({ roleId: ACCOUNT.id, version: 1 }, crypto.randomUUID()),
      () => add.mutateAsync({ roleId: ACCOUNT.id, userIds: [ACCOUNT.id] }, crypto.randomUUID()),
      () =>
        removeMember.mutateAsync({ roleId: ACCOUNT.id, userId: ACCOUNT.id }, crypto.randomUUID()),
      () =>
        setRoles.mutateAsync({ userId: ACCOUNT.id, roleIds: [], version: 0 }, crypto.randomUUID()),
      () =>
        updateUser.mutateAsync(
          { userId: ACCOUNT.id, name: "Renamed", version: 0 },
          crypto.randomUUID(),
        ),
    ]);
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const writes = capture.mock.calls[0]?.[0];
  if (!writes) {
    throw new Error("Expected mutation hooks");
  }
  return writes;
}

function countAccountReads(fetch: { mock: { calls: unknown[][] } }) {
  return fetch.mock.calls.filter(([url]) => url === "/api/rpc/account/me").length;
}

it("reuses the cached account for layout loads and rereads it for the observing layout after invalidation", async () => {
  const cache = createCache();
  const granted = { ...ACCOUNT, permissions: [PERMISSION.USER.READ, PERMISSION.USER.CREATE] };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ json: granted }));
  expect(await loadCurrentAccount(cache)).toStrictEqual(ACCOUNT);
  observeAccount(cache);
  expect(fetch).not.toHaveBeenCalled();
  invalidateCurrentAccount(cache);
  await vi.waitFor(() => expect(getCachedAccount(cache)).toStrictEqual(granted));
  expect(await loadCurrentAccount(cache)).toStrictEqual(granted);
  expect(fetch).toHaveBeenCalledOnce();
});

it("replaces an older in-flight account read with one that starts after a grant-changing commit", async () => {
  const cache = createCache();
  const observer = observeAccount(cache);
  const [updateRole] = renderGrantWrites(cache);
  if (!updateRole) {
    throw new Error("Expected the role update hook");
  }
  const old = Promise.withResolvers<Response>();
  const revoked = { ...ACCOUNT, permissions: [] };
  let reads = 0;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/me") {
      return ++reads === 1 ? old.promise : Response.json({ json: revoked });
    }
    return Response.json({ json: { roleId: ACCOUNT.id } });
  });
  void observer.refetch();
  await vi.waitFor(() => expect(reads).toBe(1));
  await expect(updateRole()).resolves.toStrictEqual({ roleId: ACCOUNT.id });
  await vi.waitFor(() => expect(getCachedAccount(cache)).toStrictEqual(revoked));
  old.resolve(Response.json({ json: ACCOUNT }));
  await vi.waitFor(() => expect(cache.isFetching()).toBe(0));
  expect(getCachedAccount(cache)).toStrictEqual(revoked);
  expect(countAccountReads(fetch)).toBe(2);
});

it("keeps every grant-changing write resolved and unrepeated, and the last snapshot, when its account read fails", async () => {
  const cache = createCache();
  observeAccount(cache);
  const writes = renderGrantWrites(cache);
  expect(writes).toHaveLength(8);
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/me") {
      throw new TypeError("Offline refresh");
    }
    return Response.json({
      json:
        typeof url === "string" && url.includes("/user/")
          ? { userId: ACCOUNT.id }
          : { roleId: ACCOUNT.id },
    });
  });
  for (const [index, write] of writes.entries()) {
    await expect(write()).resolves.toStrictEqual(
      index >= 6 ? { userId: ACCOUNT.id } : { roleId: ACCOUNT.id },
    );
    await vi.waitFor(() => expect(countAccountReads(fetch)).toBe(index + 1));
    await vi.waitFor(() => expect(cache.isFetching()).toBe(0));
    expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  }
  expect(fetch).toHaveBeenCalledTimes(writes.length * 2);
});

it("rereads the account only after a grant-changing write succeeds", async () => {
  const cache = createCache();
  observeAccount(cache);
  const [updateRole] = renderGrantWrites(cache);
  if (!updateRole) {
    throw new Error("Expected the role update hook");
  }
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline write"));
  await expect(updateRole()).rejects.toMatchObject({ reason: "network" });
  await vi.waitFor(() => expect(cache.isMutating()).toBe(0));
  expect(countAccountReads(fetch)).toBe(0);
  expect(fetch).toHaveBeenCalledOnce();
});
