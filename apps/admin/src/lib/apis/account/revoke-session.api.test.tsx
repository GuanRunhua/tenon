import { QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { appearanceSchema } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { clearAccountSessionsCache, getAccountSessionsQueryOptions } from "./get-sessions.api.ts";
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
  appearance: appearanceSchema.parse({}),
  permissions: [],
};
afterEach(() => vi.restoreAllMocks());
function mount() {
  const onAuthError = vi.fn<() => void>();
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
        ? await hooks.one.mutateAsync({ sessionId: SESSION_ID })
        : await hooks.others.mutateAsync();
    expect(writes).toBe(1);
    expect(reads).toBe(1);
    expect(cache.getQueryState(options.queryKey)?.status).toBe("error");
    expect(output).toBeUndefined();
    unsubscribe();
    cache.clear();
  },
);
it.each(["one", "others"] as const)(
  "rejects %s before invalidation, and retires a late auth failure before recovery",
  async (kind) => {
    const { cache, hooks, onAuthError } = mount();
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    const late = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => late.promise);
    const write =
      kind === "one"
        ? hooks.one.mutateAsync({ sessionId: SESSION_ID })
        : hooks.others.mutateAsync();
    const outcome = write.catch((error: unknown) => error);
    clearAccountSessionsCache(cache);
    late.resolve(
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
    await expect(outcome).resolves.toMatchObject({ reason: "cancelled" });
    expect(onAuthError).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    cache.clear();
  },
);
it.each(["one", "others"] as const)(
  "keeps a late confirmed %s ACK without invalidating a replacement device family",
  async (kind) => {
    const { cache, hooks } = mount();
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    const late = Promise.withResolvers<Response>();
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => late.promise);
    const write =
      kind === "one"
        ? hooks.one.mutateAsync({ sessionId: SESSION_ID })
        : hooks.others.mutateAsync();
    clearAccountSessionsCache(cache);
    late.resolve(new Response(null));
    await write;
    expect(invalidate).not.toHaveBeenCalled();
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
        ? hooks.one.mutateAsync({ sessionId: SESSION_ID })
        : hooks.others.mutateAsync();
    await expect(write).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(invalidate).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    cache.clear();
  },
);
