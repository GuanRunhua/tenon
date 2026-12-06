import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { useCreateUser } from "#/lib/apis/user/create-user.api.ts";
import { useDeleteUser } from "#/lib/apis/user/delete-user.api.ts";
import { useDisableUser } from "#/lib/apis/user/disable-user.api.ts";
import { useEnableUser } from "#/lib/apis/user/enable-user.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { useResetUserPassword } from "#/lib/apis/user/reset-user-password.api.ts";
import { useRestoreUser } from "#/lib/apis/user/restore-user.api.ts";
import { useRevokeUserSessions } from "#/lib/apis/user/revoke-user-sessions.api.ts";
import { useUndoDeleteUser } from "#/lib/apis/user/undo-delete-user.api.ts";
import { useUpdateUser } from "#/lib/apis/user/update-user.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

const USER_ID = "019a17e4-3c4b-7000-8000-000000000002";
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
const ACCOUNT: Parameters<typeof setCachedAccount>[1] = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Admin",
  email: "admin@example.test",
  locale: "en",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  permissions: [],
  preferences: DEFAULT_APPEARANCE,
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

it("invalidates both User-list modes only after confirmed administrative sign-out and keeps lifecycle/account intact", async () => {
  const cache = new QueryClient();
  setCachedAccount(cache, ACCOUNT);
  const cases = getListCases();
  for (const entry of cases) {
    cache.setQueryData(entry.options.queryKey, entry.data);
  }
  const capture = vi.fn<(value: ReturnType<typeof useRevokeUserSessions>) => void>();
  function Probe() {
    capture(useRevokeUserSessions());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const revoke = capture.mock.calls[0]?.[0];
  if (!revoke) {
    throw new Error("Expected admin session mutation");
  }
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(Response.json({ json: { userId: USER_ID } }));
  const idempotencyKey = crypto.randomUUID();
  await expect(revoke.mutateAsync({ userId: USER_ID }, idempotencyKey)).resolves.toStrictEqual({
    userId: USER_ID,
  });
  expect(request).toHaveBeenCalledOnce();
  expect(new Headers(request.mock.calls[0]?.[1]?.headers).get("idempotency-key")).toBe(
    idempotencyKey,
  );
  for (const entry of cases) {
    expect(cache.getQueryState(entry.options.queryKey)?.isInvalidated).toBe(true);
  }
  const snapshot = cache
    .getQueryCache()
    .getAll()
    .map((query) => query.state.data);
  expect(snapshot).toContainEqual(ACCOUNT);
  cache.clear();
});
const CURSOR_PAGE = {
  items: [],
  pagination: {
    pageSize: 20,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    endCursor: null,
  },
};
// Native cache addresses cover both caller modes without inventing cursor counts or page numbers.
function getListCases() {
  return [
    { options: getUserListQueryOptions({}), data: PAGE },
    {
      options: getUserListQueryOptions({
        filter: {
          combinator: "and",
          rules: [{ field: "status", operator: "=", value: "deleted" }],
        },
      }),
      data: PAGE,
    },
    { options: getUserListQueryOptions({ pagination: "cursor" }), data: CURSOR_PAGE },
    { options: getUserListQueryOptions({ roleId: ROLE_ID }), data: PAGE },
    {
      options: getUserListQueryOptions({ pagination: "cursor", roleId: ROLE_ID }),
      data: CURSOR_PAGE,
    },
    {
      options: getUserListQueryOptions({ pagination: "cursor", after: "position" }),
      data: CURSOR_PAGE,
    },
  ];
}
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
        undoDelete: ReturnType<typeof useUndoDeleteUser>;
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
      undoDelete: useUndoDeleteUser(),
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
it("keeps raw create/reset credentials out of pending and settled MutationCache with owning success invalidation", async () => {
  const cases = ["create", "reset"] as const;
  expect(cases).toHaveLength(2);
  for (const kind of cases) {
    const cache = new QueryClient();
    setCachedAccount(cache, ACCOUNT);
    const hooks = renderMutations(cache);
    const listCases = getListCases();
    expect(listCases).toHaveLength(6);
    for (const { options, data } of listCases) {
      cache.setQueryData(options.queryKey, data);
    }
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    const writing =
      kind === "create"
        ? hooks.create.mutateAsync(
            {
              name: "User",
              email: "user@example.test",
              password: "AbcD2345EfgH6789",
            },
            crypto.randomUUID(),
          )
        : hooks.reset.mutateAsync(
            {
              userId: USER_ID,
              newPassword: "AbcD2345EfgH6789",
              isPasswordResetEmailRequested: false,
            },
            crypto.randomUUID(),
          );
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const mutation = cache.getMutationCache().getAll()[0];
    expect(mutation?.state.status).toBe("pending");
    expect(mutation?.state.variables).toBeInstanceOf(Promise);
    expect(JSON.stringify(mutation?.state)).not.toContain("AbcD2345EfgH6789");
    expect(mutation?.options.onSuccess).toBeTypeOf("function");
    pending.resolve(Response.json({ json: { userId: USER_ID } }));
    expect(await writing).toStrictEqual({ userId: USER_ID });
    expect(await mutation?.state.variables).toStrictEqual({ userId: USER_ID });
    expect(mutation?.state.data).toStrictEqual({ userId: USER_ID });
    for (const { options } of listCases) {
      expect(cache.getQueryCache().find({ queryKey: options.queryKey })?.state.isInvalidated).toBe(
        true,
      );
    }
    fetch.mockRestore();
    cache.clear();
  }
});
it("invalidates every list address for all eight acknowledged operations", async () => {
  const cache = new QueryClient();
  setCachedAccount(cache, ACCOUNT);
  const hooks = renderMutations(cache);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({ json: { userId: USER_ID } }),
  );
  const writes = [
    () =>
      hooks.create.mutateAsync(
        {
          name: "User",
          email: "user@example.test",
          password: "AbcD2345EfgH6789",
        },
        crypto.randomUUID(),
      ),
    () =>
      hooks.update.mutateAsync(
        { userId: USER_ID, name: "Renamed", version: 0 },
        crypto.randomUUID(),
      ),
    () => hooks.disable.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.enable.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.delete.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.restore.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.undoDelete.mutateAsync({ userId: USER_ID, version: 1 }, crypto.randomUUID()),
    () =>
      hooks.reset.mutateAsync(
        {
          userId: USER_ID,
          newPassword: "AbcD2345EfgH6789",
          isPasswordResetEmailRequested: false,
        },
        crypto.randomUUID(),
      ),
  ];
  expect(writes).toHaveLength(8);
  for (const write of writes) {
    const listCases = getListCases();
    expect(listCases).toHaveLength(6);
    for (const { options, data } of listCases) {
      cache.setQueryData(options.queryKey, data);
    }
    await write();
    for (const { options } of listCases) {
      expect(cache.getQueryCache().find({ queryKey: options.queryKey })?.state.isInvalidated).toBe(
        true,
      );
    }
  }
  cache.clear();
});

it("does not invalidate after any of the eight failed writes and never retries", async () => {
  const cache = new QueryClient();
  setCachedAccount(cache, ACCOUNT);
  const hooks = renderMutations(cache);
  const writes = [
    () =>
      hooks.create.mutateAsync(
        {
          name: "User",
          email: "user@example.test",
          password: "AbcD2345EfgH6789",
        },
        crypto.randomUUID(),
      ),
    () =>
      hooks.update.mutateAsync(
        { userId: USER_ID, name: "Renamed", version: 0 },
        crypto.randomUUID(),
      ),
    () => hooks.disable.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.enable.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.delete.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.restore.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    () => hooks.undoDelete.mutateAsync({ userId: USER_ID, version: 1 }, crypto.randomUUID()),
    () =>
      hooks.reset.mutateAsync(
        {
          userId: USER_ID,
          newPassword: "AbcD2345EfgH6789",
          isPasswordResetEmailRequested: false,
        },
        crypto.randomUUID(),
      ),
  ];
  expect(writes).toHaveLength(8);
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      {
        json: {
          defined: false,
          code: TENON_ERRORS.USER_STATE_CONFLICT.code,
          message: TENON_ERRORS.USER_STATE_CONFLICT.message,
          data: { tenon: TENON_ERRORS.USER_STATE_CONFLICT },
        },
      },
      { status: 409 },
    ),
  );
  for (const write of writes) {
    const listCases = getListCases();
    expect(listCases).toHaveLength(6);
    for (const { options, data } of listCases) {
      cache.setQueryData(options.queryKey, data);
    }
    await expect(write()).rejects.toMatchObject({ code: "USER_STATE_CONFLICT" });
    for (const { options } of listCases) {
      expect(cache.getQueryCache().find({ queryKey: options.queryKey })?.state.isInvalidated).toBe(
        false,
      );
    }
  }
  expect(request).toHaveBeenCalledTimes(8);
  cache.clear();
});

it("refreshes every list address after an edit conflict on a rename, and after no other write", async () => {
  const cache = new QueryClient();
  setCachedAccount(cache, ACCOUNT);
  const hooks = renderMutations(cache);
  const writes = [
    {
      isEditor: true,
      write: () =>
        hooks.update.mutateAsync(
          { userId: USER_ID, name: "Renamed", version: 0 },
          crypto.randomUUID(),
        ),
    },
    {
      isEditor: false,
      write: () => hooks.disable.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
    },
  ];
  expect(writes).toHaveLength(2);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      {
        json: {
          defined: true,
          code: TENON_ERRORS.EDIT_CONFLICT.code,
          message: TENON_ERRORS.EDIT_CONFLICT.message,
          data: { tenon: TENON_ERRORS.EDIT_CONFLICT },
        },
      },
      { status: 409 },
    ),
  );
  for (const { isEditor, write } of writes) {
    const listCases = getListCases();
    for (const { options, data } of listCases) {
      cache.setQueryData(options.queryKey, data);
    }
    await expect(write()).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
    for (const { options } of listCases) {
      expect(cache.getQueryCache().find({ queryKey: options.queryKey })?.state.isInvalidated).toBe(
        isEditor,
      );
    }
  }
  cache.clear();
});

it("keeps a successful write confirmed even when its list refresh fails", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { create } = renderMutations(cache);
  const options = getUserListQueryOptions({});
  cache.setQueryData(options.queryKey, PAGE);
  const observer = new QueryObserver(cache, options);
  const unsubscribe = observer.subscribe(() => {});
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((url) =>
      url === "/api/rpc/user/create"
        ? Promise.resolve(Response.json({ json: { userId: USER_ID } }))
        : Promise.reject(new TypeError("offline")),
    );
  expect(
    await create.mutateAsync(
      {
        name: "User",
        email: "user@example.test",
        password: "AbcD2345EfgH6789",
      },
      crypto.randomUUID(),
    ),
  ).toStrictEqual({ userId: USER_ID });
  expect(observer.getCurrentResult().isError).toBe(true);
  expect(request.mock.calls.filter(([url]) => url === "/api/rpc/user/create")).toHaveLength(1);
  unsubscribe();
  cache.clear();
});
