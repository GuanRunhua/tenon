import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useRequestPasswordReset } from "./request-password-reset.api.ts";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

// Rendering the real hook creates its native MutationObserver without a DOM runtime.
function renderRequestHook(cache: QueryClient) {
  const capture = vi.fn<(value: ReturnType<typeof useRequestPasswordReset>) => void>();
  function Probe() {
    capture(useRequestPasswordReset());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const request = capture.mock.calls[0]?.[0];
  if (!request) {
    throw new Error("Expected request password reset hook");
  }
  return request;
}

it("fails at once offline instead of waiting to send the reset email later", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const requestReset = renderRequestHook(cache);
  onlineManager.setOnline(false);
  const request = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline"));
  let hasPaused = false;
  const unsubscribe = cache.getMutationCache().subscribe((event) => {
    hasPaused ||= event.mutation?.state.isPaused === true;
  });

  requestReset.mutate({ email: "member@example.test" });

  await vi.waitFor(() => expect(cache.getMutationCache().getAll()[0]?.state.status).toBe("error"));
  const { error } = cache.getMutationCache().getAll()[0]?.state ?? {};
  expect(error).toBeInstanceOf(TenonCommunicationException);
  expect(error).toMatchObject({ reason: "network" });
  expect(hasPaused).toBe(false);
  expect(request).toHaveBeenCalledOnce();
  unsubscribe();
  cache.clear();
});
