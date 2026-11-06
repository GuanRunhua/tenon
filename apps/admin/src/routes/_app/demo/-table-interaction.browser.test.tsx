import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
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
  id: "019a17e4-3c4b-7000-8000-000000000099",
  name: "Demo reviewer",
  email: "demo@example.test",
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

// The actual generated route, app providers, Query controllers and editable component are mounted.

function tab(label: string) {
  return page.getByRole("tab", { name: label, exact: true }).element();
}

it("keeps the selected Demo view and native row draft on decline, then changes view only on shared acceptance", async () => {
  const instance = getRouter();
  router = instance;
  instance.history.destroy();
  instance.update({
    history: createMemoryHistory({ initialEntries: ["/", "/demo/table"] }),
    context: instance.options.context,
    origin: window.location.origin,
    isServer: false,
    scrollRestoration: false,
  });
  setCachedAccount(instance.options.context.queryClient, ACCOUNT);
  await instance.load();
  await render(<RouterProvider router={instance} />);
  await expect
    .element(page.getByRole("heading", { name: "Editable table", exact: true }))
    .toBeVisible();
  await expect
    .poll(() => document.querySelector('[data-editable-row-id="operations-01"]'))
    .not.toBeNull();
  const edit = document.querySelector<HTMLButtonElement>('[data-editable-row-id="operations-01"]');
  if (!edit) {
    throw new Error("Expected actual Edit entry");
  }
  await userEvent.click(edit);
  // The editable-field marker identifies the row's native draft among the page's other forms.
  await expect
    .poll(() => document.querySelector('[data-slot="editable-table-field"] input'))
    .not.toBeNull();
  const name = document.querySelector<HTMLInputElement>('[data-slot="editable-table-field"] input');
  if (!name) {
    throw new Error("Expected native row field");
  }
  await userEvent.fill(name, "Local Demo draft");
  await userEvent.click(page.getByRole("tab", { name: "External changes", exact: true }));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Keep editing", exact: true }));
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
  expect(tab("Row editing").getAttribute("aria-selected")).toBe("true");
  expect(document.querySelector('[data-slot="editable-table-field"] input')).toBe(name);
  expect(name.value).toBe("Local Demo draft");
  await userEvent.click(page.getByRole("tab", { name: "External changes", exact: true }));
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Discard", exact: true }));
  await expect
    .element(page.getByRole("tab", { name: "External changes", exact: true }))
    .toHaveAttribute("aria-selected", "true");
  expect(document.body.textContent).toContain("External change controls");
  expect(document.querySelector('[data-slot="editable-table-field"]')).toBeNull();
  await userEvent.click(page.getByRole("tab", { name: "Multiple forms", exact: true }));
  await expect.element(page.getByText("Notification rules", { exact: true })).toBeVisible();
  expect(page.getByRole("table").elements()).toHaveLength(2);
  expect(document.body.textContent).toContain("Save profile");
});
