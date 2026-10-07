import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount, removeCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useDeleteUser } from "#/lib/apis/user/delete-user.api.ts";
import { useDisableUser } from "#/lib/apis/user/disable-user.api.ts";
import { useEnableUser } from "#/lib/apis/user/enable-user.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { useResetUserPassword } from "#/lib/apis/user/reset-user-password.api.ts";
import { useRestoreUser } from "#/lib/apis/user/restore-user.api.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { TENON_ERRORS, TenonCommunicationException } from "@tenon/exceptions";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000002";
const ACCOUNT: Parameters<typeof setCachedAccount>[1] = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Admin",
  email: "admin@example.test",
  locale: "en",
  isPasswordSetupRequired: false,
  permissions: [],
  appearance: DEFAULT_APPEARANCE,
};
const PAGE = {
  items: [],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 0,
    pageCount: 0,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};
function renderMutations(queryClient: QueryClient) {
  const capture =
    vi.fn<
      (value: {
        create: ReturnType<typeof useCreateUser>;
        update: ReturnType<typeof useUpdateUser>;
        disable: ReturnType<typeof useDisableUser>;
        enable: ReturnType<typeof useEnableUser>;
        delete: ReturnType<typeof useDeleteUser>;
        restore: ReturnType<typeof useRestoreUser>;
        reset: ReturnType<typeof useResetUserPassword>;
      }) => void
    >();
  function Probe() {
    capture({
      create: useCreateUser(),
      update: useUpdateUser(),
      disable: useDisableUser(),
      enable: useEnableUser(),
      delete: useDeleteUser(),
      restore: useRestoreUser(),
      reset: useResetUserPassword(),
    });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <Probe />
    </QueryClientProvider>,
  );
  const result = capture.mock.calls[0]?.[0];
  if (!result) {
    throw new Error("Expected real mutation hooks");
  }
  return result;
}
afterEach(() => vi.restoreAllMocks());
it("keeps raw create/reset credentials out of pending and settled MutationCache and acknowledges before invalidation", async () => {
  const cases = ["create", "reset"] as const;
  expect(cases).toHaveLength(2);
  for (const kind of cases) {
    const cache = new QueryClient();
    setCachedAccount(cache, ACCOUNT);
    const hooks = renderMutations(cache);
    const listOptions = getUserListQueryOptions({});
    cache.setQueryData(listOptions.queryKey, PAGE);
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const ack = vi.fn<() => void>(() =>
      expect(
        cache.getQueryCache().find({ queryKey: listOptions.queryKey })?.state.isInvalidated,
      ).toBe(false),
    );
    const writing =
      kind === "create"
        ? hooks.create.mutateAsync(
            {
              name: "User",
              email: "user@example.test",
              password: "AbcD2345EfgH6789",
              sendSetupEmail: false,
            },
            ack,
          )
        : hooks.reset.mutateAsync(
            { userId: USER_ID, newPassword: "AbcD2345EfgH6789", sendSetupEmail: false },
            ack,
          );
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const mutation = cache.getMutationCache().getAll()[0];
    expect(mutation?.state.status).toBe("pending");
    expect(mutation?.state.variables).toBeInstanceOf(Promise);
    expect(JSON.stringify(mutation?.state)).not.toContain("AbcD2345EfgH6789");
    expect(mutation?.options.onSuccess).toBeUndefined();
    pending.resolve(Response.json({ json: { userId: USER_ID } }));
    expect(await writing).toStrictEqual({ userId: USER_ID });
    expect(ack).toHaveBeenCalledOnce();
    expect(await mutation?.state.variables).toStrictEqual({ userId: USER_ID });
    expect(mutation?.state.data).toStrictEqual({ userId: USER_ID });
    expect(
      cache.getQueryCache().find({ queryKey: listOptions.queryKey })?.state.isInvalidated,
    ).toBe(true);
    fetch.mockRestore();
    cache.clear();
  }
});
it("invalidates every list address for all seven acknowledged operations", async () => {
  const cache = new QueryClient();
  setCachedAccount(cache, ACCOUNT);
  const hooks = renderMutations(cache);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ json: { userId: USER_ID } }),
  );
  const writes = [
    () =>
      hooks.create.mutateAsync({
        name: "User",
        email: "user@example.test",
        password: "AbcD2345EfgH6789",
        sendSetupEmail: false,
      }),
    () => hooks.update.mutateAsync({ userId: USER_ID, name: "Renamed" }),
    () => hooks.disable.mutateAsync({ userId: USER_ID }),
    () => hooks.enable.mutateAsync({ userId: USER_ID }),
    () => hooks.delete.mutateAsync({ userId: USER_ID }),
    () => hooks.restore.mutateAsync({ userId: USER_ID }),
    () =>
      hooks.reset.mutateAsync({
        userId: USER_ID,
        newPassword: "AbcD2345EfgH6789",
        sendSetupEmail: false,
      }),
  ];
  expect(writes).toHaveLength(7);
  for (const write of writes) {
    const keys = [{}, { status: "deleted" }] as const;
    for (const input of keys) {
      cache.setQueryData(getUserListQueryOptions(input).queryKey, PAGE);
    }
    await write();
    for (const input of keys) {
      expect(
        cache.getQueryCache().find({ queryKey: getUserListQueryOptions(input).queryKey })?.state
          .isInvalidated,
      ).toBe(true);
    }
  }
  cache.clear();
});
it("does not turn an acknowledged write into a failure when list refresh fails", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  setCachedAccount(cache, ACCOUNT);
  const { create } = renderMutations(cache);
  const observer = new QueryObserver(cache, getUserListQueryOptions({}));
  cache.setQueryData(getUserListQueryOptions({}).queryKey, PAGE);
  const unsubscribe = observer.subscribe(() => {});
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((url) =>
      url === "/api/rpc/user/create"
        ? Promise.resolve(Response.json({ json: { userId: USER_ID } }))
        : Promise.reject(new TypeError("offline")),
    );
  const ack = vi.fn<() => void>();
  expect(
    await create.mutateAsync(
      {
        name: "User",
        email: "user@example.test",
        password: "AbcD2345EfgH6789",
        sendSetupEmail: false,
      },
      ack,
    ),
  ).toStrictEqual({ userId: USER_ID });
  expect(ack).toHaveBeenCalledOnce();
  expect(observer.getCurrentResult().isError).toBe(true);
  expect(fetch.mock.calls.filter(([url]) => url === "/api/rpc/user/create")).toHaveLength(1);
  unsubscribe();
  cache.clear();
});
it("cancels an old session rejection before global recovery can expire the replacement login", async () => {
  const recover = vi.fn<() => void>();
  const cache = createQueryClient({ onAuthError: recover });
  setCachedAccount(cache, ACCOUNT);
  const { create } = renderMutations(cache);
  const pending = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
  const writing = create.mutateAsync({
    name: "User",
    email: "user@example.test",
    password: "AbcD2345EfgH6789",
    sendSetupEmail: false,
  });
  const settled = writing.catch((error: unknown) => error);
  await vi.waitFor(() =>
    expect(cache.getMutationCache().getAll()[0]?.state.status).toBe("pending"),
  );
  removeCachedAccount(cache);
  setCachedAccount(cache, ACCOUNT);
  pending.resolve(
    Response.json(
      {
        json: {
          defined: false,
          code: TENON_ERRORS.UNAUTHORIZED.code,
          message: TENON_ERRORS.UNAUTHORIZED.message,
          data: { tenon: TENON_ERRORS.UNAUTHORIZED },
        },
      },
      { status: 401 },
    ),
  );
  expect(await settled).toBeInstanceOf(TenonCommunicationException);
  expect(await settled).toMatchObject({ reason: "cancelled" });
  expect(recover).not.toHaveBeenCalled();
  cache.clear();
});
