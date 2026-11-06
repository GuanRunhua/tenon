import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

// Render the generated route inside the test page instead of replacing its document shell.
Reflect.deleteProperty(routeTree.options, "shellComponent");

let screen: Awaited<ReturnType<typeof render>> | undefined;
let router: ReturnType<typeof getRouter> | undefined;
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000097",
  name: "Template reviewer",
  email: "templates@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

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
  sessionStorage.clear();
  localStorage.clear();
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  vi.restoreAllMocks();
});

// The actual generated route inside the signed-in app layout, with its tab strip.
async function renderTemplate(href: string, heading: string) {
  await page.viewport(900, 900);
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
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  screen = await render(<RouterProvider router={instance} />);
  await expect.element(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  return instance;
}

it("renders More through the shared actions menu, which returns focus after a confirmation and applies a confirmed Disable", async () => {
  await renderTemplate("/demo/templates/detail", "Alex Morgan");
  const more = page.getByRole("main").getByRole("button", { name: "More actions" }).element();
  await userEvent.click(more);
  await expect.poll(() => page.getByRole("menu").query()).not.toBeNull();
  // Actual reduced motion and coarse-pointer sizing replace the old utility-name checks.
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const menu = page.getByRole("menu");
  // The shared menu moves through transitions, so reduced motion shows as no transition at all.
  await expect.poll(() => getComputedStyle(menu.element()).transitionDuration).toBe("0s");
  expect(getComputedStyle(menu.element()).animationName).toBe("none");
  const items = page.getByRole("menuitem").elements();
  expect(items).toHaveLength(3);
  await expect
    .poll(() => items.every((item) => item.getBoundingClientRect().height >= 44))
    .toBe(true);
  // Selecting focuses the trigger first, so the confirmation returns focus to it.
  await userEvent.click(page.getByRole("menuitem", { name: "Reset sign-in methods", exact: true }));
  await expect
    .poll(() => page.getByRole("alertdialog").getByRole("heading").query()?.textContent)
    .toBe("Reset Alex Morgan's sign-in methods?");
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  await expect.poll(() => document.activeElement).toBe(more);

  await userEvent.click(more);
  await expect.poll(() => page.getByRole("menu").query()).not.toBeNull();
  await userEvent.click(page.getByRole("menuitem", { name: "Disable", exact: true }));
  await expect
    .poll(() => page.getByRole("alertdialog").getByRole("heading").query()?.textContent)
    .toBe("Disable Alex Morgan?");
  // The sample writes nothing until the confirmation is accepted.
  await expect.element(page.getByRole("main").getByText("Active", { exact: true })).toBeVisible();
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Disable", exact: true }),
  );
  await expect.element(page.getByRole("main").getByText("Disabled", { exact: true })).toBeVisible();
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  await userEvent.click(more);
  await expect.poll(() => page.getByRole("menu").query()).not.toBeNull();
  await expect.element(page.getByRole("menuitem", { name: "Enable", exact: true })).toBeVisible();
});

it("previews the loading, missing and forbidden record states through ?state=", async () => {
  await renderTemplate("/demo/templates/detail?state=loading", "Member details");
  expect(document.querySelector('main [aria-busy="true"]')).not.toBeNull();
  const cases = [
    { state: "missing", heading: "This item can't be found", status: "404" },
    { state: "forbidden", heading: "You don't have access", status: "403" },
  ] as const;
  for (const { state, heading, status } of cases) {
    await screen?.unmount();
    screen = undefined;
    router?.history.destroy();
    router?.options.context.queryClient.clear();
    vi.restoreAllMocks();
    await renderTemplate(`/demo/templates/detail?state=${state}`, heading);
    expect(document.querySelector(`main [data-status="${status}"]`)).not.toBeNull();
  }
});

it("selects the views through ?tab= and keeps the overview at the bare address", async () => {
  const instance = await renderTemplate("/demo/templates/detail", "Alex Morgan");
  const viewNames = page
    .getByRole("main")
    .getByRole("tab")
    .elements()
    .map((tab) => tab.textContent);
  expect(viewNames).toStrictEqual(["Overview", "Signed-in devices", "Activity"]);
  await userEvent.click(
    page.getByRole("main").getByRole("tab", { name: "Signed-in devices", exact: true }),
  );
  await expect.poll(() => instance.state.location.search).toHaveProperty("tab", "devices");
  await expect
    .element(page.getByRole("main").getByText("Chrome · macOS", { exact: true }))
    .toBeVisible();
  await userEvent.click(page.getByRole("main").getByRole("tab", { name: "Overview", exact: true }));
  await expect.poll(() => instance.state.location.href).toBe("/demo/templates/detail");
  await expect
    .element(page.getByRole("main").getByRole("button", { name: "View all" }))
    .toHaveAttribute("href", "/demo/templates/detail?tab=activity");
});
