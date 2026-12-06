import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { getPageScrollElement } from "#/components/layout/app-layout/hooks/use-app-frame.ts";
import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import { applyAccountAppearance } from "#/lib/instances/appearance.instance.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

// Render the generated route inside the test page instead of replacing its document shell.
Reflect.deleteProperty(routeTree.options, "shellComponent");

let screen: Awaited<ReturnType<typeof render>> | undefined;
let router: ReturnType<typeof getRouter> | undefined;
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

// Without page tabs, every departure that drops unsaved input asks, as before tab drafts.
const ACCOUNT_WITHOUT_TABS = {
  ...ACCOUNT,
  preferences: preferencesSchema.parse({ layout: { isTabBarVisible: false } }),
};

beforeEach(async () => {
  await page.viewport(1440, 900);
});

afterEach(async () => {
  const transition = document.activeViewTransition;
  transition?.ready.catch(() => undefined);
  transition?.skipTransition();
  await transition?.finished;
  await screen?.unmount();
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  screen = undefined;
  router = undefined;
  applyAccountAppearance(null);
  sessionStorage.clear();
  localStorage.clear();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  vi.restoreAllMocks();
});

// The actual generated route inside the signed-in app layout.
async function renderTemplate(href: string, account = ACCOUNT) {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: ["/", href] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, account);
  await instance.load();
  screen = await render(<RouterProvider router={instance} />);
  await expect
    .element(page.getByRole("heading", { name: "Workspace settings", level: 1 }))
    .toBeVisible();
  return instance;
}

const sectionLink = (name: string) =>
  page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("link", { name: new RegExp("^" + name) });

it("moves between the sections through ?section=, keeping each section's own controls", async () => {
  const instance = await renderTemplate("/demo/templates/settings");
  await userEvent.click(sectionLink("Notifications"));
  await expect
    .poll(() => instance.state.location.search)
    .toHaveProperty("section", "notifications");
  const toggle = page.getByRole("main").getByRole("switch").first();
  expect(toggle.element().getAttribute("aria-checked")).toBe("true");
  await userEvent.click(toggle);
  expect(toggle.element().getAttribute("aria-checked")).toBe("false");
  await userEvent.click(sectionLink("Activity"));
  await expect.poll(() => instance.state.location.search).toHaveProperty("section", "activity");
  await userEvent.click(sectionLink("Security"));
  await expect.poll(() => instance.state.location.search).toHaveProperty("section", "security");
  await expect
    .element(page.getByRole("main").getByText("Sign-in methods", { exact: true }))
    .toBeVisible();
});

// The demo's own warning scope, not the kit's: General's own link keeps it mounted, so it never asks.
it("keeps a dirty General section on its own link without asking, and asks before another section without page tabs", async () => {
  const instance = await renderTemplate("/demo/templates/settings", ACCOUNT_WITHOUT_TABS);
  await userEvent.fill(page.getByRole("textbox", { name: "Workspace name" }), "Eastern branch");
  const input = page.getByRole("textbox", { name: "Workspace name" }).element();
  await userEvent.click(sectionLink("General"));
  await expect.poll(() => instance.state.location.search).toHaveProperty("section", "general");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(page.getByRole("textbox", { name: "Workspace name" }).query()).toBe(input);
  await expect.element(input).toHaveValue("Eastern branch");
  await userEvent.click(sectionLink("Notifications"));
  await expect
    .poll(() => page.getByRole("alertdialog").getByRole("heading").query()?.textContent)
    .toBe("Discard changes?");
  expect(instance.state.location.search).toHaveProperty("section", "general");
});

it("keeps the General draft with its page tab when another section opens, and restores it", async () => {
  const instance = await renderTemplate("/demo/templates/settings");
  await userEvent.fill(page.getByRole("textbox", { name: "Workspace name" }), "Eastern branch");
  await userEvent.click(sectionLink("Notifications"));
  await expect
    .poll(() => instance.state.location.search)
    .toHaveProperty("section", "notifications");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(page.getByRole("textbox", { name: "Workspace name" }).query()).toBeNull();
  expect(
    document.querySelector('[data-page-tab="/demo/templates/settings"] [data-tab-draft]'),
  ).not.toBeNull();
  await userEvent.click(sectionLink("General"));
  await expect
    .element(page.getByRole("textbox", { name: "Workspace name" }))
    .toHaveValue("Eastern branch");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("scrolls only the Activity section's list, within the page, to its last event", async () => {
  // Too short for all eight events.
  await page.viewport(1280, 600);
  await renderTemplate("/demo/templates/settings?section=activity");
  const list = page.getByRole("region", { name: "Activity" });
  const last = list.getByText("Created the workspace");
  await expect.element(last).not.toBeInViewport();
  const pageOffset = getPageScrollElement()?.scrollTop;
  await userEvent.wheel(list, { delta: { y: 2000 } });
  await expect.element(last).toBeInViewport({ ratio: 1 });
  expect(list.element().scrollTop).toBeGreaterThan(0);
  expect(getPageScrollElement()?.scrollTop).toBe(pageOffset);
});
