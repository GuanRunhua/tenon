import { afterEach, expect, it, vi } from "vite-plus/test";

import { fetchAuth } from "#/lib/utils/auth-exception.util.ts";
import { getErrorMessageKey, isUnconfirmedWrite } from "#/lib/utils/error-message.util.ts";

import { orpcClient } from "./orpc.instance.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps business RPC and native auth writes off the network in demo mode", async () => {
  vi.stubEnv("MODE", "demo");
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(Response.json({ json: null })),
  );
  vi.stubGlobal("fetch", fetch);

  const writes = [
    () => orpcClient.account.updateProfile({ name: "Unsent draft" }),
    () => orpcClient.account.revokeOtherSessions(),
    () => fetchAuth("/api/auth/request-password-reset", { method: "POST" }),
    () => fetchAuth("/api/auth/two-factor/enable", { method: "POST" }),
    () => fetchAuth("/api/auth/passkey/generate-register-options"),
  ];
  expect(writes).toHaveLength(5);
  for (const write of writes) {
    await expect(write()).rejects.toSatisfy((error: unknown) => {
      expect(getErrorMessageKey(error, "write")).toBe("common:errors.demoReadOnly");
      expect(isUnconfirmedWrite(error)).toBe(false);
      return true;
    });
  }
  expect(fetch).not.toHaveBeenCalled();

  await orpcClient.account.me();
  await fetchAuth("/api/auth/sign-in/email", { method: "POST" });
  await fetchAuth("/api/auth/sign-out", { method: "POST" });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("sends the same write RPC and auth requests outside demo mode", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(Response.json({ json: null })),
  );
  vi.stubGlobal("fetch", fetch);
  await orpcClient.account.updateProfile({ name: "Saved name" });
  await fetchAuth("/api/auth/request-password-reset", { method: "POST" });
  expect(fetch).toHaveBeenCalledTimes(2);
});
