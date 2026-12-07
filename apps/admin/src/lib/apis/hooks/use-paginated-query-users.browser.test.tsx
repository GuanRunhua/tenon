import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { renderHook } from "vitest-browser-react";

import { clearSessionState, setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { usePaginatedQuery } from "#/lib/apis/hooks/use-paginated-query.ts";
import { getUserListQueryOptions } from "#/lib/apis/user/get-user-list.api.ts";
import { DEFAULT_APPEARANCE } from "#/lib/constants/appearance.constants.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { userSearchConfig } from "@tenon/contracts";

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
const ROLE_ID = "019a17e4-3c4b-7000-8000-000000000010";
const OTHER_ROLE_ID = "019a17e4-3c4b-7000-8000-000000000011";
const USER_REQUEST_CASES = [
  { name: "offset successful completion", signOut: false, pagination: "offset", roleId: undefined },
  {
    name: "offset sign-out during the request",
    signOut: true,
    pagination: "offset",
    roleId: undefined,
  },
  { name: "cursor successful completion", signOut: false, pagination: "cursor", roleId: undefined },
  {
    name: "cursor sign-out during the request",
    signOut: true,
    pagination: "cursor",
    roleId: undefined,
  },
  {
    name: "role-scoped offset successful completion",
    signOut: false,
    pagination: "offset",
    roleId: ROLE_ID,
  },
  {
    name: "role-scoped offset sign-out during the request",
    signOut: true,
    pagination: "offset",
    roleId: ROLE_ID,
  },
  {
    name: "role-scoped cursor successful completion",
    signOut: false,
    pagination: "cursor",
    roleId: ROLE_ID,
  },
  {
    name: "role-scoped cursor sign-out during the request",
    signOut: true,
    pagination: "cursor",
    roleId: ROLE_ID,
  },
] as const;
let cache: ReturnType<typeof createQueryClient> | undefined;

afterEach(() => {
  cache?.clear();
});

it.each(USER_REQUEST_CASES)(
  "uses the real Users hook and native RPC adapter for $name",
  async ({ signOut, pagination, roleId }) => {
    expect(USER_REQUEST_CASES).toHaveLength(8);
    const queryClient = createQueryClient({
      onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
    });
    cache = queryClient;
    setCachedAccount(queryClient, ACCOUNT);
    const scope = roleId === undefined ? {} : { roleId };
    const input =
      pagination === "cursor"
        ? { pagination: "cursor" as const, after: "anchor", ...scope }
        : { page: 99, ...scope };
    const sourceOptions = getUserListQueryOptions(input);
    const page =
      pagination === "cursor"
        ? userSearchConfig.cursorOutput.parse({
            items: [],
            pagination: {
              pageSize: 20,
              hasNextPage: false,
              hasPreviousPage: true,
              startCursor: null,
              endCursor: null,
            },
          })
        : userSearchConfig.offsetOutput.parse({
            items: [],
            pagination: {
              page: 1,
              pageSize: 20,
              total: 0,
              pageCount: 0,
              hasNextPage: false,
              hasPreviousPage: false,
            },
          });
    const pending = Promise.withResolvers<Response>();
    const fetch = vi.spyOn(globalThis, "fetch").mockReturnValue(pending.promise);
    // Observe the table's query after commit, retaining its actual transport and cache ownership.
    const { result } = await renderHook(() => usePaginatedQuery(getUserListQueryOptions, input), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    await expect.poll(() => fetch.mock.calls.length).toBe(1);
    await expect.poll(() => result.current.isFetching).toBe(true);
    const call = fetch.mock.calls[0];
    const request = call?.[0];
    const signal = call?.[1]?.signal ?? (request instanceof Request ? request.signal : undefined);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    if (signOut) {
      // The real authentication boundary removes User queries; Query.destroy aborts their in-flight signal.
      clearSessionState(queryClient);
    }
    expect(signal?.aborted).toBe(signOut);
    expect(
      queryClient.getQueryCache().find({ queryKey: sourceOptions.queryKey })?.state.fetchStatus,
    ).toBe(signOut ? undefined : "fetching");
    const reply = Response.json({ json: page });
    pending.resolve(reply);
    // The adapter reads the late reply in both cases; only a live query keeps it.
    await expect.poll(() => reply.bodyUsed).toBe(true);
    await expect.poll(() => result.current.isSuccess).toBe(!signOut);
    expect(queryClient.getQueryData(sourceOptions.queryKey)).toStrictEqual(
      signOut ? undefined : page,
    );
    expect(queryClient.getQueryData(getUserListQueryOptions(scope).queryKey)).toStrictEqual(
      signOut || pagination === "cursor" ? undefined : page,
    );
    expect(
      queryClient.getQueryData(getUserListQueryOptions({ pagination: "cursor" }).queryKey),
    ).toBeUndefined();
    expect(Boolean(queryClient.getQueryCache().find({ queryKey: sourceOptions.queryKey }))).toBe(
      !signOut,
    );
    const body = call?.[1]?.body;
    if (typeof body !== "string") {
      throw new Error("Expected the real SDK serialized request body");
    }
    expect(JSON.parse(body)).toStrictEqual({ json: userSearchConfig.input.parse(input) });
    expect(JSON.parse(body).json.roleId).toBe(roleId);
    expect(queryClient.getQueryData(getUserListQueryOptions({}).queryKey)).toStrictEqual(
      roleId === undefined && !signOut && pagination === "offset" ? page : undefined,
    );
    expect(
      queryClient.getQueryData(getUserListQueryOptions({ roleId: OTHER_ROLE_ID }).queryKey),
    ).toBeUndefined();
    expect(fetch).toHaveBeenCalledOnce();
  },
);
