import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it } from "vite-plus/test";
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
  id: "019a17e4-3c4b-7000-8000-000000000098",
  name: "Template reviewer",
  email: "templates@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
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

// The generated route inside the signed-in app layout.
async function mount(href: string) {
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
  await expect.element(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
}

it("scrolls only the Activity section's list, within the page, to its last event", async () => {
  // Too short for all eight events.
  await page.viewport(1280, 600);
  await mount("/demo/templates/settings?section=activity");
  const list = page.getByRole("region", { name: "Activity" });
  const last = list.getByText("Created the workspace");
  await expect.element(last).not.toBeInViewport();
  const pageOffset = getPageScrollElement()?.scrollTop;
  await userEvent.wheel(list, { delta: { y: 2000 } });
  await expect.element(last).toBeInViewport({ ratio: 1 });
  expect(list.element().scrollTop).toBeGreaterThan(0);
  expect(getPageScrollElement()?.scrollTop).toBe(pageOffset);
});
