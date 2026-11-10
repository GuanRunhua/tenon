import { InfiniteQueryObserver, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { preferencesSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getSecurityActivityQueryOptions } from "./get-security-activity.api.ts";
import { getAccountSessionsQueryOptions } from "./get-sessions.api.ts";
import { setCachedAccount } from "./me.api.ts";
import { useRevokeOtherSessions } from "./revoke-other-sessions.api.ts";
import { useRevokeSession } from "./revoke-session.api.ts";

const SESSION_ID = "019a17e4-3c4b-7000-8000-000000000002";
const ACCOUNT = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Member",
  email: "member@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en" as const,
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
afterEach(() => vi.restoreAllMocks());
function mount() {
  const onAuthError = vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>();
  const cache = createQueryClient({ onAuthError });
  setCachedAccount(cache, ACCOUNT);
  const capture =
    vi.fn<
      (value: {
        one: ReturnType<typeof useRevokeSession>;
        others: ReturnType<typeof useRevokeOtherSessions>;
      }) => void
    >();
  function Probe() {
    capture({ one: useRevokeSession(), others: useRevokeOtherSessions() });
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const hooks = capture.mock.calls[0]?.[0];
  if (!hooks) {
    throw new Error("Expected session mutations");
  }
  return { cache, hooks, onAuthError };
}
it.each(["one", "others"] as const)(
  "retains a confirmed %s write when its active device refresh fails",
  async (kind) => {
    const { cache, hooks } = mount();
    const options = getAccountSessionsQueryOptions();
    cache.setQueryData(options.queryKey, { items: [] });
    let reads = 0;
    let writes = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (url === "/api/rpc/account/listSessions") {
        reads++;
        throw new TypeError("offline");
      }
      writes++;
      return new Response(null);
    });
    const observer = new QueryObserver(cache, { ...options, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => {});
    const output =
      kind === "one"
        ? await hooks.one.mutateAsync({ sessionId: SESSION_ID }, crypto.randomUUID())
        : await hooks.others.mutateAsync(undefined, crypto.randomUUID());
    expect(writes).toBe(1);
    expect(reads).toBe(1);
    expect(cache.getQueryState(options.queryKey)?.status).toBe("error");
    expect(output).toBeUndefined();
    unsubscribe();
    cache.clear();
  },
);
it.each(["one", "others"] as const)(
  "sends a %s write's authentication failure to global session recovery without invalidating devices",
  async (kind) => {
    const { cache, hooks, onAuthError } = mount();
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          json: {
            defined: true,
            code: "UNAUTHORIZED",
            message: "Authentication required.",
            data: { tenon: TENON_ERRORS.UNAUTHORIZED },
          },
        },
        { status: 401 },
      ),
    );
    const write =
      kind === "one"
        ? hooks.one.mutateAsync({ sessionId: SESSION_ID }, crypto.randomUUID())
        : hooks.others.mutateAsync(undefined, crypto.randomUUID());
    await expect(write).rejects.toMatchObject({ code: TENON_ERRORS.UNAUTHORIZED.code });
    expect(onAuthError).toHaveBeenCalledExactlyOnceWith(TENON_ERRORS.UNAUTHORIZED.code, undefined);
    expect(invalidate).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    cache.clear();
  },
);

it.each(["one", "others"] as const)(
  "keeps current %s rejections visible without success invalidation or automatic retry",
  async (kind) => {
    const { cache, hooks } = mount();
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        {
          json: {
            defined: true,
            code: "FORBIDDEN",
            message: "Not permitted.",
            data: { tenon: TENON_ERRORS.FORBIDDEN },
          },
        },
        { status: 403 },
      ),
    );
    const write =
      kind === "one"
        ? hooks.one.mutateAsync({ sessionId: SESSION_ID }, crypto.randomUUID())
        : hooks.others.mutateAsync(undefined, crypto.randomUUID());
    await expect(write).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(invalidate).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    cache.clear();
  },
);

it("keeps an acknowledged device write successful when its active security activity refresh fails", async () => {
  const { cache, hooks } = mount();
  const options = getSecurityActivityQueryOptions();
  const page = {
    items: [],
    pagination: {
      pageSize: 20,
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  };
  const previous = { pages: [page], pageParams: [undefined] };
  cache.setQueryData(options.queryKey, previous);
  let writes = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/rpc/account/listSecurityActivity") {
      throw new TypeError("offline");
    }
    writes++;
    return new Response(null);
  });
  const observer = new InfiniteQueryObserver(cache, { ...options, staleTime: Infinity });
  const unsubscribe = observer.subscribe(() => {});
  expect(await hooks.others.mutateAsync(undefined, crypto.randomUUID())).toBeUndefined();
  await vi.waitFor(() => expect(cache.getQueryState(options.queryKey)?.status).toBe("error"));
  expect(cache.getQueryData(options.queryKey)).toStrictEqual(previous);
  expect(writes).toBe(1);
  unsubscribe();
  cache.clear();
});
