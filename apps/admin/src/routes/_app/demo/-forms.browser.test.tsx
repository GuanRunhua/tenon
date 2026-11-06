import { createBrowserHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { setCachedAccount } from "#/lib/apis/account/me.api.ts";
import type { orpcClient } from "#/lib/instances/orpc.instance.ts";
import { routeTree } from "#/route-tree.gen.ts";
import { getRouter } from "#/router.tsx";
import { preferencesSchema } from "@tenon/contracts/schemas";

let router: ReturnType<typeof getRouter> | undefined;
const originalUrl = window.location.href;
const rootAttributes = [...document.documentElement.attributes].map((attribute) => [
  attribute.name,
  attribute.value,
]);
Reflect.deleteProperty(routeTree.options, "shellComponent");
beforeEach(async () => {
  await page.viewport(900, 800);
});
const ACCOUNT: Awaited<ReturnType<typeof orpcClient.account.me>> = {
  id: "019a17e4-3c4b-7000-8000-000000000094",
  name: "Overlay reviewer",
  email: "overlay@example.test",
  lastSignInAt: null,
  isPasswordSetupRequired: false,
  isSuperAdmin: true,
  locale: "en",
  preferences: preferencesSchema.parse({}),
  permissions: [],
};

afterEach(async () => {
  router?.history.destroy();
  router?.options.context.queryClient.clear();
  router = undefined;
  window.history.replaceState(null, "", originalUrl);
  localStorage.clear();
  sessionStorage.clear();
  for (const attribute of document.documentElement.getAttributeNames()) {
    document.documentElement.removeAttribute(attribute);
  }
  for (const [name, value] of rootAttributes) {
    if (name !== undefined && value !== undefined) {
      document.documentElement.setAttribute(name, value);
    }
  }
  vi.restoreAllMocks();
});

// The Demo card with this title.
function section(title: string) {
  const heading = page.getByRole("heading", { name: title, level: 2, exact: true }).element();
  const element = heading?.closest("section");
  if (!element) {
    throw new Error(`Missing section ${title}`);
  }
  return element;
}
function button(label: string, scope: Element = document.body) {
  return page.elementLocator(scope).getByRole("button", { name: label, exact: true }).element();
}
// The open overlay form; the layout keeps other dialogs, such as its settings, mounted closed.
function popup() {
  return (
    page
      .getByRole("dialog")
      .elements()
      .find((element) => element.hasAttribute("data-open")) ?? null
  );
}
function prompt() {
  return (
    page
      .getByRole("alertdialog")
      .elements()
      .find((element) => element.hasAttribute("data-open")) ?? null
  );
}
function field() {
  const element = page
    .getByRole("dialog")
    .getByRole("textbox", { name: /^(Name|Item)$/, exact: true })
    .element();
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Missing overlay name");
  }
  return element;
}
const OVERLAYS = [
  {
    kind: "Dialog",
    open: () => button("Edit", section("Edit record")),
    title: "Edit member",
  },
  {
    kind: "Drawer",
    open: () => {
      const item = page
        .elementLocator(section("Page form with items"))
        .getByRole("row")
        .elements()
        .find((row) => row.querySelector("td span")?.textContent === "A4 paper, 5 reams");
      if (!item) {
        throw new Error("Missing the A4 paper row");
      }
      return button("Edit", item);
    },
    title: "Edit item",
  },
] as const;

// The overlay stage inside the signed-in app layout, entered from Home in browser history, whose
// Back the page guard blocks; the shared prompt answers it.
it("asks before history navigation drops a dirty Dialog or Drawer, keeping or discarding it", async () => {
  expect(OVERLAYS).toHaveLength(2);
  for (const overlay of OVERLAYS) {
    const instance = getRouter();
    router = instance;
    instance.history.destroy();
    const history = createBrowserHistory();
    history.replace("/");
    history.flush();
    history.push("/demo/forms#overlay");
    history.flush();
    instance.update({
      history,
      context: instance.options.context,
      origin: window.location.origin,
      isServer: false,
      scrollRestoration: false,
    });
    setCachedAccount(instance.options.context.queryClient, ACCOUNT);
    await instance.load();
    const screen = await render(<RouterProvider router={instance} />);
    await expect
      .element(page.getByRole("heading", { name: "Edit record", exact: true }))
      .toBeVisible();
    await userEvent.click(overlay.open());
    await expect
      .poll(() => page.getByRole("dialog").getByRole("heading", { level: 2 }).element().textContent)
      .toBe(overlay.title);
    await userEvent.fill(field(), `Unsaved ${overlay.kind}`);
    instance.history.back();
    await expect.element(page.getByRole("alertdialog")).toMatchTextContent("Discard changes?");
    await userEvent.click(page.getByRole("button", { name: "Keep editing", exact: true }));
    await expect.poll(() => prompt()).toBeNull();
    expect(instance.state.location.pathname).toBe("/demo/forms");
    expect(field().value).toBe(`Unsaved ${overlay.kind}`);
    instance.history.back();
    await expect.element(page.getByRole("alertdialog")).toMatchTextContent("Discard changes?");
    await userEvent.click(page.getByRole("button", { name: "Discard", exact: true }));
    await expect.poll(() => instance.state.location.pathname).toBe("/");
    await expect.poll(() => popup()).toBeNull();
    await screen.unmount();
    instance.history.destroy();
    instance.options.context.queryClient.clear();
    router = undefined;
    localStorage.clear();
    sessionStorage.clear();
  }
});
