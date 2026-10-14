import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useAddRoleMembers } from "#/lib/apis/role/add-role-members.api.ts";
import { useDeleteRole } from "#/lib/apis/role/delete-role.api.ts";
import { useRemoveRoleMember } from "#/lib/apis/role/remove-role-member.api.ts";
import { useRestoreRole } from "#/lib/apis/role/restore-role.api.ts";
import { useUpdateRole } from "#/lib/apis/role/update-role.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { PERMISSION } from "@tenon/contracts/permissions";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS, TenonCommunicationException } from "@tenon/exceptions";

import {
  getAccountCacheIdentity,
  getCachedAccount,
  loadCurrentAccount,
  refreshAccountAfterWrite,
  refreshCurrentAccount,
  removeCachedAccount,
  setCachedAccount,
} from "./me.api.ts";
import { useUpdateLocale } from "./update-locale.api.ts";
import { useUpdatePreferences } from "./update-preferences.api.ts";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Reader",
  email: "reader@example.test",
  locale: "en",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [PERMISSION.USER.READ],
  appearance: appearanceSchema.parse({}),
};
const caches: QueryClient[] = [];
afterEach(() => {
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

it("explicitly reads despite static layout caching and coalesces simultaneous refresh triggers", async () => {
  const cache = createCache();
  const identity = getAccountCacheIdentity(cache);
  const granted = { ...ACCOUNT, permissions: [PERMISSION.USER.READ, PERMISSION.USER.CREATE] };
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  expect(await loadCurrentAccount(cache)).toStrictEqual(ACCOUNT);
  expect(fetch).not.toHaveBeenCalled();
  const first = refreshCurrentAccount(cache);
  expect(refreshCurrentAccount(cache)).toBe(first);
  expect(refreshCurrentAccount(cache)).toBe(first);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  pending.resolve(Response.json({ json: granted }));
  await first;
  expect(getCachedAccount(cache)).toStrictEqual(granted);
  expect(getAccountCacheIdentity(cache)).toBe(identity);
  expect(await loadCurrentAccount(cache)).toStrictEqual(granted);
  expect(fetch).toHaveBeenCalledOnce();
});

it("queues a post-commit read when a write finishes during an older in-flight poll", async () => {
  const cache = createCache();
  const old = Promise.withResolvers<Response>();
  const changed = { ...ACCOUNT, permissions: [] };
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(Response.json({ json: changed }));
  const polling = refreshCurrentAccount(cache);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const committed = refreshCurrentAccount(cache, { afterMutation: true });
  expect(refreshCurrentAccount(cache, { afterMutation: true })).toBe(committed);
  old.resolve(Response.json({ json: ACCOUNT }));
  await Promise.all([polling, committed]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(getCachedAccount(cache)).toStrictEqual(changed);
});

it("does not overwrite a later session, even after the same user signs in again", async () => {
  const cases = ["signed-out", "same-account", "different-account"] as const;
  expect(cases).toHaveLength(3);
  for (const kind of cases) {
    const cache = createCache();
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const reading = refreshCurrentAccount(cache).catch(() => {});
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    removeCachedAccount(cache);
    const replacement = {
      ...ACCOUNT,
      id: kind === "different-account" ? "019a17e4-3c4b-7000-8000-000000000002" : ACCOUNT.id,
    };
    if (kind !== "signed-out") {
      setCachedAccount(cache, replacement);
    }
    pending.resolve(Response.json({ json: { ...ACCOUNT, permissions: [PERMISSION.USER.CREATE] } }));
    await reading;
    expect(getCachedAccount(cache)).toStrictEqual(kind === "signed-out" ? undefined : replacement);
    fetch.mockRestore();
  }
});

it("discards old-session authentication errors but recovers current-session failures", async () => {
  const cases = [
    [TENON_ERRORS.UNAUTHORIZED, false],
    [TENON_ERRORS.UNAUTHORIZED, true],
    [TENON_ERRORS.ACCOUNT_DISABLED, false],
    [TENON_ERRORS.ACCOUNT_DISABLED, true],
  ] as const;
  expect(cases).toHaveLength(4);
  for (const [error, isOldSession] of cases) {
    const recovery = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
    const cache = createQueryClient({ onAuthError: recovery });
    caches.push(cache);
    setCachedAccount(cache, ACCOUNT);
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const reading = refreshCurrentAccount(cache).catch((failure: unknown) => failure);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    if (isOldSession) {
      removeCachedAccount(cache);
      setCachedAccount(cache, ACCOUNT);
    }
    pending.resolve(
      Response.json(
        {
          json: { defined: true, code: error.code, message: error.message, data: { tenon: error } },
        },
        { status: error.code === TENON_ERRORS.UNAUTHORIZED.code ? 401 : 403 },
      ),
    );
    await reading;
    expect(recovery.mock.calls).toStrictEqual(isOldSession ? [] : [[error.code]]);
    expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
    fetch.mockRestore();
  }
});

it("preserves confirmed preferences when a poll completes late, and fresh grants when a preference ACK completes late", async () => {
  const cases = ["read-last", "write-last"] as const;
  expect(cases).toHaveLength(2);
  for (const order of cases) {
    const cache = createCache();
    const capture = vi.fn<(mutation: ReturnType<typeof useUpdatePreferences>) => void>();
    function Probe() {
      capture(useUpdatePreferences());
      return null;
    }
    renderToStaticMarkup(
      <QueryClientProvider client={cache}>
        <Probe />
      </QueryClientProvider>,
    );
    const mutation = capture.mock.calls[0]?.[0];
    if (!mutation) {
      throw new Error("Expected preference mutation");
    }
    const read = Promise.withResolvers<Response>();
    const write = Promise.withResolvers<Response>();
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReturnValueOnce(read.promise)
      .mockReturnValueOnce(write.promise);
    const reading = refreshCurrentAccount(cache);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const writing = mutation.mutateAsync({ themeMode: "dark" });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const preferences = { ...ACCOUNT, appearance: { ...ACCOUNT.appearance, themeMode: "dark" } };
    const grants = { ...ACCOUNT, permissions: [PERMISSION.USER.READ, PERMISSION.USER.CREATE] };
    if (order === "read-last") {
      write.resolve(Response.json({ json: preferences }));
      await writing;
      read.resolve(Response.json({ json: grants }));
    } else {
      read.resolve(Response.json({ json: grants }));
      await reading;
      write.resolve(Response.json({ json: preferences }));
    }
    await Promise.all([reading, writing]);
    expect(getCachedAccount(cache)).toStrictEqual({
      ...grants,
      appearance: preferences.appearance,
    });
    fetch.mockRestore();
  }
});

it("keeps the last account snapshot after an ordinary network refresh failure", async () => {
  const cache = createCache();
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline"));
  await expect(refreshCurrentAccount(cache)).rejects.toBeInstanceOf(TenonCommunicationException);
  expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  expect(fetch).toHaveBeenCalledOnce();
});

it("preserves a newer preference ACK even when structural sharing retains the original value", async () => {
  const cases = ["appearance", "locale"] as const;
  expect(cases).toHaveLength(2);
  for (const kind of cases) {
    const cache = createCache();
    const capture =
      vi.fn<
        (writes: {
          preferences: ReturnType<typeof useUpdatePreferences>;
          locale: ReturnType<typeof useUpdateLocale>;
        }) => void
      >();
    function Probe() {
      capture({ preferences: useUpdatePreferences(), locale: useUpdateLocale() });
      return null;
    }
    renderToStaticMarkup(
      <QueryClientProvider client={cache}>
        <Probe />
      </QueryClientProvider>,
    );
    const writes = capture.mock.calls[0]?.[0];
    if (!writes) {
      throw new Error("Expected preference mutations");
    }
    const read = Promise.withResolvers<Response>();
    const write = Promise.withResolvers<Response>();
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockReturnValueOnce(read.promise)
      .mockReturnValueOnce(write.promise);
    const reading = refreshCurrentAccount(cache);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const writing =
      kind === "appearance"
        ? writes.preferences.mutateAsync({ themeMode: ACCOUNT.appearance.themeMode })
        : writes.locale.mutateAsync({ locale: ACCOUNT.locale });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    write.resolve(Response.json({ json: ACCOUNT }));
    await writing;
    expect(getCachedAccount(cache)).toBe(ACCOUNT);
    read.resolve(
      Response.json({
        json: {
          ...ACCOUNT,
          permissions: [],
          ...(kind === "appearance"
            ? { appearance: { ...ACCOUNT.appearance, themeMode: "dark" } }
            : { locale: "zh-CN" }),
        },
      }),
    );
    await reading;
    expect(getCachedAccount(cache)).toStrictEqual({ ...ACCOUNT, permissions: [] });
    fetch.mockRestore();
  }
});

it("all six grant-affecting native mutation hooks refresh account.me without rejecting an acknowledged write", async () => {
  const cache = createCache();
  const capture = vi.fn<(writes: (() => Promise<unknown>)[]) => void>();
  function Probe() {
    const update = useUpdateRole(),
      remove = useDeleteRole(),
      restore = useRestoreRole(),
      add = useAddRoleMembers(),
      removeMember = useRemoveRoleMember(),
      setRoles = useSetUserRoles();
    capture([
      () =>
        update.mutateAsync({
          roleId: ACCOUNT.id,
          name: { en: "Readers", "zh-CN": null },
          permissions: [],
        }),
      () => remove.mutateAsync({ roleId: ACCOUNT.id }),
      () => restore.mutateAsync({ roleId: ACCOUNT.id }),
      () => add.mutateAsync({ roleId: ACCOUNT.id, userIds: [ACCOUNT.id] }),
      () => removeMember.mutateAsync({ roleId: ACCOUNT.id, userId: ACCOUNT.id }),
      () => setRoles.mutateAsync({ userId: ACCOUNT.id, roleIds: [] }),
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
  expect(writes).toHaveLength(6);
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
    await expect(write()).resolves.toMatchObject(
      index === 5 ? { userId: ACCOUNT.id } : { roleId: ACCOUNT.id },
    );
    await vi.waitFor(() =>
      expect(fetch.mock.calls.filter(([url]) => url === "/api/rpc/account/me")).toHaveLength(
        index + 1,
      ),
    );
    await vi.waitFor(() => expect(cache.isFetching()).toBe(0));
    expect(getCachedAccount(cache)).toStrictEqual(ACCOUNT);
  }
});

it("refreshes after a write only when it succeeds within the session that started it", async () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ json: ACCOUNT }));
  const failing = createCache();
  await expect(
    refreshAccountAfterWrite(failing, () => Promise.reject(new Error("Write failed"))),
  ).rejects.toThrow("Write failed");
  const cache = createCache();
  const write = Promise.withResolvers<string>();
  const result = refreshAccountAfterWrite(cache, () => write.promise);
  removeCachedAccount(cache);
  setCachedAccount(cache, ACCOUNT);
  write.resolve("written");
  await expect(result).resolves.toBe("written");
  expect(fetch).not.toHaveBeenCalled();
});
