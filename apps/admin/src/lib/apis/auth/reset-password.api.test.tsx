import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useResetPassword } from "./reset-password.api.ts";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

// Rendering the real hook creates its native MutationObserver without a DOM runtime.
function renderResetHook(cache: QueryClient) {
  const capture = vi.fn<(value: ReturnType<typeof useResetPassword>) => void>();
  function Probe() {
    capture(useResetPassword());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const reset = capture.mock.calls[0]?.[0];
  if (!reset) {
    throw new Error("Expected reset password hook");
  }
  return reset;
}

function getMutationState(cache: QueryClient) {
  return cache.getMutationCache().getAll()[0]?.state;
}

it("keeps the new password and the reset token out of MutationCache while pending and after success", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const reset = renderResetHook(cache);
  const native = Promise.withResolvers<Response>();
  const request = vi.spyOn(globalThis, "fetch").mockReturnValue(native.promise);
  const cached = () =>
    JSON.stringify(
      cache
        .getMutationCache()
        .getAll()
        .map((mutation) => ({ state: mutation.state, options: mutation.options })),
    );

  const done = reset.mutateAsync({
    newPassword: "secret-new-password",
    token: "secret-reset-token",
  });

  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(getMutationState(cache)?.status).toBe("pending");
  expect(cached()).not.toMatch(/secret-new-password|secret-reset-token/);
  native.resolve(Response.json({ status: true }));
  await done;
  expect(getMutationState(cache)?.status).toBe("success");
  expect(cached()).not.toMatch(/secret-new-password|secret-reset-token/);
  // Serialization shows a Promise as {}, so check the tracked value and its removal directly.
  const mutation = cache.getMutationCache().getAll()[0];
  expect(mutation?.state.variables).toBeInstanceOf(Promise);
  await expect(mutation?.state.variables).resolves.toBeUndefined();
  expect(mutation?.options.gcTime).toBe(0);
  cache.clear();
});

it("fails at once offline instead of waiting to send the reset later", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const reset = renderResetHook(cache);
  onlineManager.setOnline(false);
  const request = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline"));
  let hasPaused = false;
  const unsubscribe = cache.getMutationCache().subscribe((event) => {
    hasPaused ||= event.mutation?.state.isPaused === true;
  });

  await expect(
    reset.mutateAsync({ newPassword: "secret-new-password", token: "secret-reset-token" }),
  ).rejects.toBeInstanceOf(TenonCommunicationException);
  expect(getMutationState(cache)?.status).toBe("error");
  expect(getMutationState(cache)?.error).toBeInstanceOf(TenonCommunicationException);
  expect(getMutationState(cache)?.error).toMatchObject({ reason: "network" });
  expect(hasPaused).toBe(false);
  onlineManager.setOnline(true);
  await cache.resumePausedMutations();
  expect(request).toHaveBeenCalledOnce();
  unsubscribe();
  cache.clear();
});
