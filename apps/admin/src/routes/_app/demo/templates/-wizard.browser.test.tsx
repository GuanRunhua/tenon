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
  id: "019a17e4-3c4b-7000-8000-000000000096",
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

// Without page tabs, every departure that drops unsaved input asks, as before tab drafts.
const ACCOUNT_WITHOUT_TABS = {
  ...ACCOUNT,
  preferences: preferencesSchema.parse({ layout: { isTabBarVisible: false } }),
};

// The actual generated route inside the signed-in app layout and its shared page guard.
async function renderTemplate(account = ACCOUNT) {
  await page.viewport(900, 900);
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: ["/", "/demo/templates/wizard"] }),
    context: instance.options.context,
    origin: "http://localhost",
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, account);
  await instance.load();
  screen = await render(<RouterProvider router={instance} />);
  await expect.element(page.getByRole("heading", { name: "New project", level: 1 })).toBeVisible();
  return instance;
}

const WIZARD_TAB = '[data-page-tab="/demo/templates/wizard"]';

// The open prompt's copy once Cancel has taken focus, as it does before the modal hides its opener.
async function readPrompt() {
  const prompt = page.getByRole("alertdialog");
  await expect.element(prompt.getByRole("button", { name: "Cancel", exact: true })).toHaveFocus();
  return {
    title: prompt.getByRole("heading").element().textContent,
    description: prompt.getByRole("paragraph").element().textContent,
    actions: prompt
      .getByRole("button")
      .elements()
      .map((button) => button.textContent),
  };
}

it("closes a clean wizard's tab through Cancel without asking", async () => {
  const instance = await renderTemplate();
  await expect.poll(() => document.querySelector(WIZARD_TAB)).not.toBeNull();
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => instance.state.location.pathname).toBe("/");
  await expect.poll(() => document.querySelector(WIZARD_TAB)).toBeNull();
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("asks with the named close prompt before Cancel closes a drafted wizard's tab", async () => {
  const instance = await renderTemplate();
  await userEvent.fill(page.getByRole("textbox", { name: "Project name" }), "Eastern purchasing");
  const input = page.getByRole("textbox", { name: "Project name" }).element();
  await expect.poll(() => document.querySelector(`${WIZARD_TAB} [data-tab-draft]`)).not.toBeNull();
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Cancel", exact: true }),
  );
  expect(await readPrompt()).toStrictEqual({
    title: "Close “New project”?",
    description: "This tab has unsaved changes. They won't be saved.",
    actions: ["Cancel", "Close and discard"],
  });
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => page.getByRole("alertdialog").query()).toBeNull();
  expect(instance.state.location.pathname).toBe("/demo/templates/wizard");
  expect(document.querySelector(`${WIZARD_TAB} [data-tab-draft]`)).not.toBeNull();
  expect(page.getByRole("textbox", { name: "Project name" }).query()).toBe(input);
  await expect.element(input).toHaveValue("Eastern purchasing");

  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Cancel", exact: true }),
  );
  await readPrompt();
  await userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: "Close and discard", exact: true }),
  );
  await expect.poll(() => instance.state.location.pathname).toBe("/");
  // The accepted close discards the input, so leaving asks nothing more.
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  await expect.poll(() => document.querySelector(WIZARD_TAB)).toBeNull();
});

it("leaves a clean wizard through Cancel without page tabs, without asking", async () => {
  const instance = await renderTemplate(ACCOUNT_WITHOUT_TABS);
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => instance.state.location.pathname).toBe("/demo/templates/detail");
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("requires a name and submits through the steps", async () => {
  await renderTemplate();
  await userEvent.click(page.getByRole("main").getByRole("button", { name: "Next", exact: true }));
  await expect.poll(() => page.getByRole("main").getByRole("alert").query()).not.toBeNull();
  expect(
    page.getByRole("heading", { name: "Basic information", exact: true }).query()?.textContent,
  ).toBe("Basic information");
  await userEvent.fill(page.getByRole("textbox", { name: "Project name" }), "Eastern purchasing");
  await userEvent.click(page.getByRole("main").getByRole("button", { name: "Next", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Budget and schedule", exact: true }))
    .toBeVisible();
  await userEvent.click(page.getByRole("main").getByRole("button", { name: "Next", exact: true }));
  await expect.element(page.getByRole("heading", { name: "Confirm", exact: true })).toBeVisible();
  await expect
    .element(page.getByRole("main").getByText("Eastern purchasing", { exact: true }))
    .toBeVisible();
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Submit", exact: true }),
  );
  await expect
    .poll(() =>
      page
        .getByRole("heading", { name: "Project created", exact: true })
        .element()
        .closest("[data-status]"),
    )
    .not.toBeNull();
  await expect
    .element(page.getByRole("main"))
    .toMatchTextContent("“Eastern purchasing” was created in this sample; nothing was sent.");
});

it("starts a fresh wizard from Create another, which protects new input again", async () => {
  await renderTemplate(ACCOUNT_WITHOUT_TABS);
  await userEvent.fill(page.getByRole("textbox", { name: "Project name" }), "Eastern purchasing");
  await userEvent.click(page.getByRole("main").getByRole("button", { name: "Next", exact: true }));
  await expect
    .element(page.getByRole("heading", { name: "Budget and schedule", exact: true }))
    .toBeVisible();
  await userEvent.click(page.getByRole("main").getByRole("button", { name: "Next", exact: true }));
  await expect.element(page.getByRole("heading", { name: "Confirm", exact: true })).toBeVisible();
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Submit", exact: true }),
  );
  await expect
    .poll(() => page.getByRole("button", { name: "Create another", exact: true }).query())
    .not.toBeNull();
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Create another", exact: true }),
  );
  await expect.element(page.getByRole("textbox", { name: "Project name" })).toHaveValue("");
  await userEvent.fill(page.getByRole("textbox", { name: "Project name" }), "Second project");
  await userEvent.click(
    page.getByRole("main").getByRole("button", { name: "Cancel", exact: true }),
  );
  await expect.poll(() => page.getByRole("alertdialog").query()).not.toBeNull();
});
