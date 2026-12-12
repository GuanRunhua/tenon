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
    path: "/demo/advanced-forms/dialog",
    heading: "Edit record",
    open: () => button("Edit", section("Edit record")),
    title: "Edit member",
  },
  {
    kind: "Drawer",
    path: "/demo/advanced-forms/drawer",
    heading: "Page form with items",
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

// Enter through real browser history so Back and tab actions share the production guard.
async function openDemo(path: string) {
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  const history = createBrowserHistory();
  history.replace("/");
  history.flush();
  history.push(path);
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
  return { instance, screen };
}

it("asks before history navigation drops a dirty Dialog or Drawer, keeping or discarding it", async () => {
  expect(OVERLAYS).toHaveLength(2);
  for (const overlay of OVERLAYS) {
    const { instance, screen } = await openDemo(overlay.path);
    await expect
      .element(page.getByRole("heading", { name: overlay.heading, exact: true }))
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
    expect(instance.state.location.pathname).toBe(overlay.path);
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

it("keeps the first phone date range editable while configuration and live data open independently", async () => {
  await page.viewport(390, 844);
  const { instance } = await openDemo("/demo/forms#date-range");
  expect(instance.state.location.pathname).toBe("/demo/forms/date-time");
  expect(instance.state.location.hash).toBe("date-range");
  await expect
    .element(page.getByRole("heading", { name: "Date range picker", exact: true }))
    .toBeVisible();
  const card = page.getByRole("region", { name: "Date range picker", exact: true });
  const start = card.getByRole("textbox").first();
  await expect.element(start).toBeVisible();
  expect(start.element().getBoundingClientRect().top).toBeGreaterThan(0);
  expect(start.element().getBoundingClientRect().bottom).toBeLessThan(window.innerHeight);
  expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
  const title = card.getByRole("heading", { name: "Date range picker", exact: true });
  const titleId = title.element().id;
  expect(titleId).not.toBe("");
  expect(document.querySelectorAll(`#${CSS.escape(titleId)}`)).toHaveLength(1);
  expect(document.querySelectorAll("#date-range")).toHaveLength(1);
  expect(page.getByRole("group", { name: "Current model" }).elements()).toHaveLength(0);
  await userEvent.fill(start, "05/02/2026");
  await userEvent.keyboard("{Escape}");
  await userEvent.click(button("Form configuration"));
  const settings = page.getByRole("dialog", { name: "Form configuration" });
  await expect.element(settings).toBeVisible();
  await userEvent.click(settings.getByRole("button", { name: "Close", exact: true }));
  await expect.poll(() => popup()).toBeNull();
  await expect.element(start).toHaveValue("05/02/2026");
  const inspection = page.getByText("View data", { exact: true }).first();
  await userEvent.click(inspection);
  await expect
    .element(page.getByRole("group", { name: "Current model", exact: true }))
    .toMatchTextContent("2026-02-04T13:00:00.000Z");
  await userEvent.click(inspection);
  await expect
    .poll(() => page.getByRole("group", { name: "Current model", exact: true }).elements())
    .toHaveLength(0);
  await expect.element(start).toHaveValue("05/02/2026");
});

it("guards a phone row when moving to a separate external changes page", async () => {
  await page.viewport(390, 844);
  const { instance } = await openDemo("/demo/table");
  const edit = page
    .getByRole("article", { name: "Access review", exact: true })
    .getByRole("button", { name: /Edit/ });
  await expect.element(edit).toBeVisible();
  expect(edit.element().getBoundingClientRect().top).toBeGreaterThan(0);
  expect(edit.element().getBoundingClientRect().bottom).toBeLessThan(window.innerHeight);
  await userEvent.click(edit);
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await userEvent.fill(name, "");
  await userEvent.click(button("Save"));
  await expect.element(name).toHaveAttribute("aria-invalid", "true");
  await userEvent.fill(name, "Unsaved rule");
  void instance.navigate({ to: "/demo/table/external" });
  await expect.element(page.getByRole("alertdialog")).toMatchTextContent("Discard changes?");
  await userEvent.click(button("Keep editing"));
  await expect.poll(() => prompt()).toBeNull();
  expect(instance.state.location.pathname).toBe("/demo/table/row");
  await expect.element(name).toHaveValue("Unsaved rule");
  await userEvent.click(button("Cancel"));
  await instance.navigate({ to: "/demo/table/external" });
  await expect
    .element(page.getByRole("heading", { name: "External changes", level: 1 }))
    .toBeVisible();
  await expect.element(edit).toBeVisible();
  expect(page.getByText("Unsaved rule").elements()).toHaveLength(0);
});

it("refuses departure during a held row save, then protects the other forms together", async () => {
  await page.viewport(390, 844);
  const { instance } = await openDemo("/demo/table/multiple");
  await userEvent.click(page.getByRole("button", { name: "Scenario settings", exact: true }));
  const settings = page.getByRole("dialog", { name: "Scenario settings" });
  await userEvent.click(settings.getByRole("combobox", { name: "Row save result" }));
  await userEvent.click(page.getByRole("option", { name: "Delayed save · complete manually" }));
  await userEvent.click(settings.getByRole("button", { name: "Close", exact: true }));
  await expect.poll(() => popup()).toBeNull();

  const currentName = (name: string) => page.getByRole("article", { name, exact: true });
  await expect.element(currentName("Access review")).toBeVisible();
  await expect.element(currentName("Weekly digest")).toBeVisible();
  const operations = page.getByRole("group", { name: "Operations rules", exact: true });
  const notifications = page.getByRole("group", { name: "Notification rules", exact: true });
  const displayName = page.getByRole("textbox", { name: "Display name", exact: true });
  const operationsName = operations.getByRole("textbox", { name: "Name", exact: true });
  const notificationsName = notifications.getByRole("textbox", { name: "Name", exact: true });
  await userEvent.click(currentName("Access review").getByRole("button", { name: /Edit/ }));
  await userEvent.fill(operationsName, "Access audited");
  await userEvent.click(currentName("Weekly digest").getByRole("button", { name: /Edit/ }));
  await userEvent.fill(notificationsName, "Unsaved notification rule");
  await userEvent.fill(displayName, "Unsaved profile");

  const pending = page.getByRole("button", { name: "Complete pending saves (1)", exact: true });
  try {
    await userEvent.click(operations.getByRole("button", { name: "Save", exact: true }));
    await expect.element(pending).toBeVisible();
    const warn = vi.spyOn(console, "warn");
    void instance.navigate({ to: "/demo/table/external" });
    await expect
      .poll(() => warn.mock.calls.flat().join(" "))
      .toContain("a protected form is still saving");
    expect(prompt()).toBeNull();
    expect(instance.state.location.pathname).toBe("/demo/table/multiple");
  } finally {
    if (pending.elements().length > 0) {
      await userEvent.click(pending);
    }
  }
  await expect.element(currentName("Access audited")).toBeVisible();

  void instance.navigate({ to: "/demo/table/external" });
  await expect.element(page.getByRole("alertdialog")).toMatchTextContent("Discard changes?");
  await userEvent.click(button("Keep editing"));
  await expect.poll(() => prompt()).toBeNull();
  await expect.element(notificationsName).toHaveValue("Unsaved notification rule");
  await expect.element(displayName).toHaveValue("Unsaved profile");
  expect(instance.state.location.pathname).toBe("/demo/table/multiple");

  void instance.navigate({ to: "/demo/table/external" });
  await expect.element(page.getByRole("alertdialog")).toMatchTextContent("Discard changes?");
  await userEvent.click(button("Discard"));
  await expect
    .element(page.getByRole("heading", { name: "External changes", level: 1 }))
    .toBeVisible();
  expect(instance.state.location.pathname).toBe("/demo/table/external");
});
