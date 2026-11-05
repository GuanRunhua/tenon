import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getPageScrollElement } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000001",
  name: "Before",
  email: "profile@example.test",
  lastSignInAt: "2026-10-14T00:00:00Z",
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
// One page of 20 events, with more to load.
const ACTIVITY = {
  items: Array.from({ length: 20 }, (_, index) => ({
    id: `019a17e4-3c4b-7000-8000-${String(index).padStart(12, "0")}`,
    occurredAt: "2026-10-14T00:00:00Z",
    action: "user.revokeSession",
    outcome: "success",
    errorCode: null,
    ipAddress: "192.0.2.1",
    userAgent: "Mozilla/5.0 (Macintosh) Chrome/130",
    administratorName: null,
    revokedSessionCount: 0,
    affectedUserAgent: "Mozilla/5.0 (Windows NT 10.0) Firefox/140",
    passkeyName: null,
  })),
  pagination: {
    pageSize: 20,
    hasNextPage: true,
    hasPreviousPage: false,
    startCursor: "start-0",
    endCursor: "next-20",
  },
};
let router: ReturnType<typeof getRouter> | undefined;

// The root route's shell renders the whole document; without it the app renders inside the test
// page, as the router then wraps the root in a fragment.
Reflect.deleteProperty(routeTree.options, "shellComponent");

afterEach(() => {
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  router = undefined;
  applyAccountAppearance(null);
  localStorage.clear();
  sessionStorage.clear();
});

// The generated route inside the signed-in app layout, reading activity from a stubbed API.
async function mount(href: string) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
    if (url.pathname === "/api/rpc/account/listSecurityActivity") {
      return Response.json({ json: ACTIVITY });
    }
    throw new Error(`Unexpected request to ${url.pathname}`);
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: [href] }),
    context: instance.options.context,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  await render(<RouterProvider router={instance} />);
  await expect.element(page.getByRole("heading", { name: "My account" })).toBeVisible();
}

it("scrolls only the activity list, within the page, to Load more", async () => {
  await page.viewport(1280, 600);
  await mount("/account?section=activity");
  const list = page.getByRole("region", { name: "Recent activity" });
  await expect.element(list.getByRole("listitem")).toHaveLength(20);
  const more = list.getByRole("button", { name: "Load more" });
  await expect.element(more).not.toBeInViewport();
  const pageOffset = getPageScrollElement()?.scrollTop;
  await userEvent.wheel(list, { delta: { y: 4000 } });
  await expect.element(more).toBeInViewport({ ratio: 1 });
  expect(list.element().scrollTop).toBeGreaterThan(0);
  expect(getPageScrollElement()?.scrollTop).toBe(pageOffset);
});
