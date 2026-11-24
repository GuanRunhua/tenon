import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { useOpenNextPage } from "./use-open-next-page.ts";

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // The browser project emulates reduced motion.
  await setReducedMotion("reduce");
});

async function setReducedMotion(value: "reduce" | "no-preference") {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}

async function renderOpener() {
  const opener: { open?: ReturnType<typeof useOpenNextPage> } = {};
  function Opener() {
    const open = useOpenNextPage();
    useEffect(() => {
      opener.open = open;
    });
    return null;
  }
  const root = createRootRoute({ component: Opener });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/reset-password" }),
      createRoute({ getParentRoute: () => root, path: "/sign-in" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/reset-password"] }),
  });
  await router.load();
  await render(<RouterProvider router={router} />);
  const preload = vi.spyOn(router, "preloadRoute");
  const navigate = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
  const open = (options: Parameters<ReturnType<typeof useOpenNextPage>>[0]) =>
    opener.open?.(options);
  return { open, preload, navigate };
}

it("preloads at once and opens the page once the completion motion has played; a retry opens at once", async () => {
  await setReducedMotion("no-preference");
  const { open, preload, navigate } = await renderOpener();
  vi.useFakeTimers();
  const target = { to: "/sign-in" } as const;
  const opening = open(target);
  expect(preload).toHaveBeenCalledWith(target);
  await vi.advanceTimersByTimeAsync(1199);
  expect(navigate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await opening;
  expect(navigate).toHaveBeenCalledWith(target);
  // Continue after a failed opening: the motion has already played.
  const retry = open(target);
  await vi.advanceTimersByTimeAsync(0);
  await retry;
  expect(navigate).toHaveBeenCalledTimes(2);
});

it("waits only for the preload under reduced motion", async () => {
  const { open, preload, navigate } = await renderOpener();
  vi.useFakeTimers();
  const opening = open({ to: "/sign-in" });
  await vi.advanceTimersByTimeAsync(0);
  await opening;
  expect(preload).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledTimes(1);
});
