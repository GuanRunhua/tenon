import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { TenonCommunicationException } from "@tenon/exceptions";

import { useSignOut } from "./sign-out.api.ts";

// Node has no document navigation; a session end is observed as a requested page load.
const { startPageLoad } = vi.hoisted(() => ({ startPageLoad: vi.fn<(href: string) => void>() }));
vi.mock("#/lib/utils/page-load.util.ts", () => ({ startPageLoad }));

afterEach(() => {
  onlineManager.setOnline(true);
  startPageLoad.mockReset();
  vi.restoreAllMocks();
});

// Rendering the real hook creates its native MutationObserver without a DOM runtime.
function renderSignOutHook(cache: QueryClient) {
  const capture = vi.fn<(value: ReturnType<typeof useSignOut>) => void>();
  function Probe() {
    capture(useSignOut());
    return null;
  }
  renderToStaticMarkup(
    <QueryClientProvider client={cache}>
      <Probe />
    </QueryClientProvider>,
  );
  const signOut = capture.mock.calls[0]?.[0];
  if (!signOut) {
    throw new Error("Expected sign-out hook");
  }
  return signOut;
}

it("fails at once offline instead of ending the session later", async () => {
  const cache = createQueryClient({ onAuthError() {} });
  const signOut = renderSignOutHook(cache);
  onlineManager.setOnline(false);
  const request = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Offline"));
  let hasPaused = false;
  const unsubscribe = cache.getMutationCache().subscribe((event) => {
    hasPaused ||= event.mutation?.state.isPaused === true;
  });

  signOut.mutate();

  await vi.waitFor(() => expect(cache.getMutationCache().getAll()[0]?.state.status).toBe("error"));
  const { error } = cache.getMutationCache().getAll()[0]?.state ?? {};
  expect(error).toBeInstanceOf(TenonCommunicationException);
  expect(error).toMatchObject({ reason: "network" });
  expect(hasPaused).toBe(false);
  expect(request).toHaveBeenCalledOnce();
  expect(startPageLoad).not.toHaveBeenCalled();
  unsubscribe();
  cache.clear();
});
