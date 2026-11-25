import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getAppearanceSnapshot } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000081",
  name: "Layout reader",
  email: "layout@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: false,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};
const ROOT_ATTRIBUTES = [...document.documentElement.attributes].map(({ name, value }) => ({
  name,
  value,
}));
let router: ReturnType<typeof getRouter> | undefined;
// The root route's shell renders the whole document; without it the app renders inside the test
// page.
Reflect.deleteProperty(routeTree.options, "shellComponent");

afterEach(() => {
  vi.restoreAllMocks();
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  router = undefined;
  localStorage.clear();
  sessionStorage.clear();
  for (const name of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(name);
  }
  for (const { name, value } of ROOT_ATTRIBUTES) {
    document.documentElement.setAttribute(name, value);
  }
});

function mockAccountRead(respond: () => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = new URL(url instanceof Request ? url.url : url, "http://localhost").pathname;
    if (path !== "/api/rpc/account/me") {
      throw new Error(`Unexpected request ${path}`);
    }
    return respond();
  });
}

function createTestRouter(path: string) {
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    context: instance.options.context,
    history: createMemoryHistory({ initialEntries: [path] }),
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  return instance;
}

it("shows a failed account read as the whole page with Try again, which loads the layout once the read succeeds", async () => {
  await page.viewport(1280, 800);
  let isOffline = true;
  const reads = mockAccountRead(() => {
    if (isOffline) {
      throw new TypeError("offline");
    }
    return Response.json({ json: ACCOUNT });
  });
  const instance = createTestRouter("/");
  await instance.load();
  await render(<RouterProvider router={instance} />);

  // The layout's own failure has no layout around it, so its error supplies the page's main.
  const main = page.getByRole("main");
  await expect.element(main.getByRole("alert")).toBeVisible();
  await expect.element(main.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  expect(page.getByRole("navigation", { name: "Main navigation" }).query()).toBeNull();
  expect(reads).toHaveBeenCalledOnce();

  isOffline = false;
  await userEvent.click(main.getByRole("button", { name: "Try again", exact: true }));
  await expect.element(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  expect(page.getByRole("main").getByRole("alert").query()).toBeNull();
  expect(reads).toHaveBeenCalledTimes(2);
});

it("readies a preloaded page without restyling or translating the page on screen, and applies the account's look and language once the page opens", async () => {
  const account = {
    ...ACCOUNT,
    id: "019a17e4-3c4b-7000-8000-000000000082",
    locale: "zh-CN",
    preferences: preferencesSchema.parse({ themeMode: "dark" }),
  } satisfies typeof ACCOUNT;
  const reads = mockAccountRead(() => Response.json({ json: account }));
  // A completed sign-in preloads its next page while the guest page stays on screen.
  const instance = createTestRouter("/sign-in");
  const { i18n } = instance.options.context;
  const appearance = getAppearanceSnapshot();

  await instance.preloadRoute({ to: "/" });
  expect(reads).toHaveBeenCalledOnce();
  expect(getAppearanceSnapshot()).toBe(appearance);
  expect(i18n.language).toBe("en");

  instance.history.push("/");
  await instance.load();
  expect(getAppearanceSnapshot()).toMatchObject({ accountId: account.id, isDark: true });
  expect(i18n.language).toBe("zh-CN");
});
