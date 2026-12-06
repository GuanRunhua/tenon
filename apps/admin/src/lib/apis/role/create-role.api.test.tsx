import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { useDeleteUser } from "#/lib/apis/user/delete-user.api.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { useSendUserWelcomeEmail } from "#/lib/apis/user/send-user-welcome-email.api.ts";
import { useSetUserRoles } from "#/lib/apis/user/set-user-roles.api.ts";
import { useUndoDeleteUser } from "#/lib/apis/user/undo-delete-user.api.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

import { useAddRoleMembers } from "./add-role-members.api.ts";
import { useCreateRole } from "./create-role.api.ts";
import { useDeleteRole } from "./delete-role.api.ts";
import { getRoleListQueryOptions } from "./get-role-list.api.ts";
import { useRemoveRoleMember } from "./remove-role-member.api.ts";
import { useRestoreRole } from "./restore-role.api.ts";
import { useUndoDeleteRole } from "./undo-delete-role.api.ts";
import { useUpdateRole } from "./update-role.api.ts";
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
const USER_ID = "019a17e4-3c4b-7000-8000-000000000020";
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
// Capture actual native hooks; no production API seam changes Query ownership.
function mount(cache: QueryClient) {
  const capture = vi.fn<(writes: (() => Promise<unknown>)[]) => void>();
  function Probe() {
    const create = useCreateRole(),
      update = useUpdateRole(),
      remove = useDeleteRole(),
      restore = useRestoreRole(),
      add = useAddRoleMembers(),
      removeMember = useRemoveRoleMember(),
      set = useSetUserRoles(),
      deleteUser = useDeleteUser(),
      email = useSendUserWelcomeEmail(),
      undoRemove = useUndoDeleteRole(),
      undoDeleteUser = useUndoDeleteUser();
    capture([
      () =>
        create.mutateAsync(
          { key: "editors", name: { en: "Editors" }, permissions: [] },
          crypto.randomUUID(),
        ),
      () =>
        update.mutateAsync(
          { roleId: ROLE_ID, name: { en: "Editors" }, permissions: [], version: 0 },
          crypto.randomUUID(),
        ),
      () => remove.mutateAsync({ roleId: ROLE_ID }, crypto.randomUUID()),
      () => restore.mutateAsync({ roleId: ROLE_ID }, crypto.randomUUID()),
      () => add.mutateAsync({ roleId: ROLE_ID, userIds: [USER_ID] }, crypto.randomUUID()),
      () => removeMember.mutateAsync({ roleId: ROLE_ID, userId: USER_ID }, crypto.randomUUID()),
      () =>
        set.mutateAsync({ userId: USER_ID, roleIds: [ROLE_ID], version: 0 }, crypto.randomUUID()),
      () => deleteUser.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
      () => email.mutateAsync({ userId: USER_ID }, crypto.randomUUID()),
      () => undoRemove.mutateAsync({ roleId: ROLE_ID, version: 1 }, crypto.randomUUID()),
      () => undoDeleteUser.mutateAsync({ userId: USER_ID, version: 1 }, crypto.randomUUID()),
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
    throw new Error("Expected hooks");
  }
  return writes;
}
afterEach(() => vi.restoreAllMocks());
it("acknowledged relationship writes invalidate both private families; resend invalidates only Users", async () => {
  const cache = new QueryClient();
  const writes = mount(cache);
  expect(writes).toHaveLength(11);
  const role = getRoleListQueryOptions({ q: "catalog" });
  const user = getUserListQueryOptions({ roleId: ROLE_ID });
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    Response.json({
      json: requestPath(url).includes("/role/") ? { roleId: ROLE_ID } : { userId: USER_ID },
    }),
  );
  for (const [index, write] of writes.entries()) {
    cache.setQueryData(role.queryKey, PAGE);
    cache.setQueryData(user.queryKey, PAGE);
    await write();
    expect(cache.getQueryCache().find({ queryKey: role.queryKey })?.state.isInvalidated).toBe(
      index !== 8,
    );
    expect(cache.getQueryCache().find({ queryKey: user.queryKey })?.state.isInvalidated).toBe(true);
  }
  expect(fetch).toHaveBeenCalledTimes(11);
  cache.clear();
});
it("every rejected write leaves both families fresh and performs exactly one request", async () => {
  const cache = new QueryClient();
  const writes = mount(cache);
  const role = getRoleListQueryOptions({});
  const user = getUserListQueryOptions({});
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      {
        json: {
          defined: true,
          code: "FORBIDDEN",
          message: "Denied",
          data: { tenon: TENON_ERRORS.FORBIDDEN },
        },
      },
      { status: 403 },
    ),
  );
  for (const write of writes) {
    cache.setQueryData(role.queryKey, PAGE);
    cache.setQueryData(user.queryKey, PAGE);
    await expect(write()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(cache.getQueryCache().find({ queryKey: role.queryKey })?.state.isInvalidated).toBe(
      false,
    );
    expect(cache.getQueryCache().find({ queryKey: user.queryKey })?.state.isInvalidated).toBe(
      false,
    );
  }
  expect(fetch).toHaveBeenCalledTimes(11);
  cache.clear();
});
it("an edit conflict refreshes both families after role.update, role.delete and user.setRoles only", async () => {
  const cache = new QueryClient();
  const writes = mount(cache);
  expect(writes).toHaveLength(11);
  const role = getRoleListQueryOptions({});
  const user = getUserListQueryOptions({});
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
  for (const [index, write] of writes.entries()) {
    cache.setQueryData(role.queryKey, PAGE);
    cache.setQueryData(user.queryKey, PAGE);
    await expect(write()).rejects.toMatchObject({ code: "EDIT_CONFLICT" });
    // Index 1 is role.update, index 2 role.delete and index 6 user.setRoles.
    const refreshes = index === 1 || index === 2 || index === 6;
    expect(cache.getQueryCache().find({ queryKey: role.queryKey })?.state.isInvalidated).toBe(
      refreshes,
    );
    expect(cache.getQueryCache().find({ queryKey: user.queryKey })?.state.isInvalidated).toBe(
      refreshes,
    );
  }
  cache.clear();
});
it("a failed background role read cannot reject or repeat acknowledged creation", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const writes = mount(cache);
  const create = writes[0];
  if (!create) {
    throw new Error("Expected create hook");
  }
  const options = getRoleListQueryOptions({});
  cache.setQueryData(options.queryKey, PAGE);
  const observer = new QueryObserver(cache, { ...options, staleTime: Infinity });
  const unsubscribe = observer.subscribe(() => {});
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (requestPath(url).endsWith("role/create")) {
      return Response.json({ json: { roleId: ROLE_ID } });
    }
    throw new TypeError("Offline");
  });
  await expect(create()).resolves.toStrictEqual({ roleId: ROLE_ID });
  expect(observer.getCurrentResult().isError).toBe(true);
  expect(observer.getCurrentResult().data).toStrictEqual(PAGE);
  expect(fetch.mock.calls.filter(([url]) => requestPath(url).endsWith("role/create"))).toHaveLength(
    1,
  );
  unsubscribe();
  cache.clear();
});

// Fetch supports three native input forms; inspect their addresses without coercing request objects.
function requestPath(value: Parameters<typeof fetch>[0]) {
  if (typeof value === "string") {
    return value;
  }
  return value instanceof URL ? value.href : value.url;
}
