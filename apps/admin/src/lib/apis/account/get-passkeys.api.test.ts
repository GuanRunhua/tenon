import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";

import { getPasskeysQueryOptions } from "./get-passkeys.api.ts";
import { removeCachedAccount } from "./me.api.ts";

const PASSKEY = {
  id: "019a17e4-3c4b-7000-8000-000000000031",
  name: null,
  createdAt: "2026-10-08T07:05:00Z",
};
afterEach(() => vi.restoreAllMocks());

it("caches only each passkey's validated id, name and creation time", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      Response.json({ json: { items: [{ ...PASSKEY, publicKey: "private", counter: 3 }] } }),
    );
  const options = getPasskeysQueryOptions();
  expect(await cache.query(options)).toStrictEqual({ items: [PASSKEY] });
  expect(request.mock.calls[0]?.[0]).toBe("/api/rpc/account/listPasskeys");
  expect(cache.getQueryData(options.queryKey)).toStrictEqual({ items: [PASSKEY] });
  cache.clear();
});

it("drops the previous account's passkeys at authentication removal", () => {
  const cache = createQueryClient({ onAuthError() {} });
  const options = getPasskeysQueryOptions();
  cache.setQueryData(options.queryKey, { items: [PASSKEY] });
  cache.setQueryData(["public-health"], { healthy: true });
  removeCachedAccount(cache);
  expect(cache.getQueryData(options.queryKey)).toBeUndefined();
  expect(cache.getQueryData(["public-health"])).toStrictEqual({ healthy: true });
  cache.clear();
});
