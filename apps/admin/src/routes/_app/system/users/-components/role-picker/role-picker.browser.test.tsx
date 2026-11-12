import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import type { Role } from "@tenon/contracts";
import { setUserRolesInputSchema } from "@tenon/contracts/schemas";

import { RolePicker } from "./role-picker.tsx";
const CATALOG: Role[] = Array.from({ length: 121 }, (_value, index) => ({
  id: `019a17e4-3c4b-7000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
  key: `role-${index + 1}`,
  name: { en: `Role ${index + 1}` },
  status: "active",
  permissions: [],
  memberCount: 0,
  createdAt: "2026-10-01T00:00:00Z",
  version: 0,
}));
let screen: Awaited<ReturnType<typeof render>> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await screen?.unmount();
  screen = undefined;
  cache?.clear();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// A real 121-row catalog distinguishes navigation from an assignment-set size limit; the picker's
// memory list state still renders inside a route, as every signed-in form does.
async function renderPage(initialCount: number, initialCatalog: Role[] = CATALOG) {
  await page.viewport(1280, 900);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  let catalog = initialCatalog.slice();
  const requests: unknown[] = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    requests.push(input);
    const filtered = catalog.filter(
      (role) => !input.q || Object.values(role.name).some((text) => text?.includes(input.q)),
    );
    const pageCount = Math.ceil(filtered.length / 20);
    const page = Math.min(input.page, Math.max(1, pageCount));
    return Response.json({
      json: {
        items: filtered.slice((page - 1) * 20, page * 20),
        pagination: {
          page,
          pageSize: 20,
          total: filtered.length,
          pageCount,
          hasNextPage: page < pageCount,
          hasPreviousPage: page > 1,
        },
      },
    });
  });
  const initial =
    initialCount === 1 ? initialCatalog.slice(-1) : initialCatalog.slice(0, initialCount);
  function Probe() {
    const [value, setValue] = useState(initial.map((role) => role.id));
    return (
      <>
        <RolePicker value={value} onChange={setValue} initialRoles={initial} />
        <output data-selected={JSON.stringify(value)} />
      </>
    );
  }
  const router = createRouter({
    routeTree: createRootRoute({ component: Probe }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  screen = await render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  await expect
    .poll(() => document.body.textContent)
    .toContain(`Page 1 of ${Math.max(1, Math.ceil(initialCatalog.length / 20))}`);
  return {
    fetch,
    requests,
    i18n,
    removeRole: (id: string) => {
      catalog = catalog.filter((role) => role.id !== id);
    },
  };
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
const searchInput = page.getByRole("textbox", { name: /^Search roles/ });

it("reaches distinct IDs on page7 and retains removable off-page and stale selections across search", async () => {
  const { requests, removeRole } = await renderPage(1);
  const last = CATALOG[120];
  if (!last) {
    throw new Error("Expected last catalog row");
  }
  for (let page = 2; page <= 7; page++) {
    await userEvent.click(button("Next"));
    await expect.poll(() => document.body.textContent).toContain(`Page ${page} of 7`);
  }
  await expect.element(page.getByRole("checkbox", { name: /role-121/ })).toBeChecked();
  expect(requests).toHaveLength(7);
  removeRole(last.id);
  // The field keeps typed spacing while the request carries the trimmed keyword from page 1.
  await userEvent.fill(searchInput, "Role 2 ");
  await expect.poll(() => document.body.textContent).toContain("Page 1 of 1");
  await expect.element(searchInput).toHaveValue("Role 2 ");
  expect(requests.at(-1)).toMatchObject({ q: "Role 2", page: 1 });
  expect(page.getByRole("checkbox", { name: /role-121/ }).query()).toBeNull();
  expect(
    page.getByRole("button", { name: "Remove Role 121 (role-121)", exact: true }).query(),
  ).not.toBeNull();
  await userEvent.click(
    page.getByRole("button", { name: "Remove Role 121 (role-121)", exact: true }),
  );
  expect(document.body.textContent).toContain("0 of 100 selected");
  await expect
    .poll(() => page.getByRole("status").query()?.getAttribute("data-selected"))
    .toBe("[]");
});
it("blocks selection101, permits deselection, and accepts a later catalog identity after making room", async () => {
  await renderPage(100);
  await userEvent.fill(searchInput, "Role 101");
  await expect.poll(() => page.getByRole("checkbox", { name: /role-101/ }).query()).not.toBeNull();
  const option = page.getByRole("checkbox", { name: /role-101/ });

  expect(option.element().getAttribute("aria-disabled")).toBe("true");
  await userEvent.click(page.getByRole("button", { name: "Remove Role 1 (role-1)", exact: true }));
  await expect.element(option).not.toHaveAttribute("aria-disabled", "true");
  await userEvent.click(option);
  await expect
    .poll(() => page.getByRole("status").query()?.getAttribute("data-selected"))
    .toContain(CATALOG[100]?.id ?? "missing");
  const selected = JSON.parse(
    page.getByRole("status").query()?.getAttribute("data-selected") ?? "null",
  );
  expect(selected).toHaveLength(100);
  expect(
    setUserRolesInputSchema.safeParse({ userId: CATALOG[0]?.id, roleIds: selected, version: 0 })
      .success,
  ).toBe(true);
  expect(
    setUserRolesInputSchema.safeParse({
      userId: CATALOG[0]?.id,
      roleIds: [...selected, CATALOG[0]?.id],
      version: 0,
    }).success,
  ).toBe(false);
});
it("preserves an oversized historical selection until the operator removes an entry", async () => {
  await renderPage(101);
  expect(document.body.textContent).toContain("101 of 100 selected");
  await userEvent.click(
    page.getByRole("button", { name: "Remove Role 101 (role-101)", exact: true }),
  );
  expect(document.body.textContent).toContain("100 of 100 selected");
  await userEvent.click(button("Clear selection"));
  await expect
    .poll(() => page.getByRole("status").query()?.getAttribute("data-selected"))
    .toBe("[]");
});

it("identifies fallback homonyms by key and keeps selected maps reactive across search without locale requests", async () => {
  const first = CATALOG[0],
    second = CATALOG[1];
  if (!first || !second) {
    throw new Error("Expected catalog fixtures");
  }
  const literal = "{{name}} $t(other) <strong>Editor</strong>";
  const catalog = [
    { ...first, key: "first-editor", name: { en: literal } },
    { ...second, key: "second-editor", name: { en: "Other English", "zh-CN": literal } },
  ];
  const { requests, i18n } = await renderPage(0, catalog);
  await i18n.loadLanguages("zh-CN");
  await i18n.changeLanguage("zh-CN");
  await expect
    .element(page.getByRole("textbox", { name: i18n.t("role:labels.searchRoles") }))
    .toBeVisible();
  // A read started by the language change reaches fetch only after the RPC link; one real input
  // round trip lets it arrive before the count.
  await userEvent.hover(page.getByRole("textbox", { name: i18n.t("role:labels.searchRoles") }));
  expect(requests).toHaveLength(1);
  expect(catalog).toHaveLength(2);
  for (const role of catalog) {
    const option = page.getByRole("checkbox", { name: new RegExp(role.key) });

    await expect.element(option).toHaveAttribute("aria-label", `${literal} (${role.key})`);
    await userEvent.click(option);
  }
  await expect
    .poll(() => page.getByRole("status").query()?.getAttribute("data-selected"))
    .toBe(JSON.stringify(catalog.map((role) => role.id)));
  await userEvent.fill(
    page.getByRole("textbox", { name: i18n.t("role:labels.searchRoles"), exact: true }),
    "no matching name",
  );
  await expect.poll(() => document.body.textContent).toContain(i18n.t("role:labels.noRoles"));
  expect(
    page
      .getByRole("button", {
        name: i18n.t("role:labels.removeSelection", { name: `${literal} (first-editor)` }),
        exact: true,
      })
      .query(),
  ).not.toBeNull();
  expect(
    page
      .getByRole("button", {
        name: i18n.t("role:labels.removeSelection", { name: `${literal} (second-editor)` }),
        exact: true,
      })
      .query(),
  ).not.toBeNull();
  const reads = requests.length;
  await i18n.changeLanguage("en");
  await expect.element(searchInput).toBeVisible();
  await userEvent.hover(searchInput);
  expect(requests).toHaveLength(reads);
  expect(
    page.getByRole("button", { name: "Remove Other English (second-editor)", exact: true }).query(),
  ).not.toBeNull();
  expect(document.querySelector("strong")).toBeNull();
  await userEvent.click(
    page.getByRole("button", { name: "Remove Other English (second-editor)", exact: true }),
  );
  await expect
    .poll(() => page.getByRole("status").query()?.getAttribute("data-selected"))
    .toBe(JSON.stringify([first.id]));
});

it("marks paused previous-search roles while retaining selections and search focus", async () => {
  await renderPage(1);
  onlineManager.setOnline(false);
  await userEvent.fill(searchInput, "Other");
  await expect
    .element(
      page.getByText(
        "You're offline. Showing previous results; loading will continue when you're back online.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(searchInput).toHaveFocus();
  const scrollbox = page
    .getByRole("checkbox", { name: /role-1\)/ })
    .element()
    .closest("label")?.parentElement;
  if (!scrollbox) {
    throw new Error("Expected role list scrollbox");
  }
  const qualifier = page
    .getByText(
      "You're offline. Showing previous results; loading will continue when you're back online.",
      { exact: true },
    )
    .element();
  expect(scrollbox.scrollHeight).toBeGreaterThan(scrollbox.clientHeight);
  expect(scrollbox.scrollTop).toBe(0);
  expect(qualifier.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    scrollbox.getBoundingClientRect().top,
  );
  expect(qualifier.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  expect(qualifier.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(scrollbox.contains(qualifier)).toBe(false);
  await expect.element(page.getByRole("checkbox", { name: /role-1\)/ })).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Remove Role 121 (role-121)", exact: true }))
    .toBeVisible();
  expect(document.body.textContent).not.toContain("Loading");
});
