import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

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
}));
let root: ReturnType<typeof createRoot> | undefined;
let cache: QueryClient | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  cache?.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
// A real 121-row catalog distinguishes navigation from an assignment-set size limit; the picker's
// memory list state still renders inside a route, as every signed-in form does.
async function mount(initialCount: number, initialCatalog: Role[] = CATALOG) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no scrolling geometry for Router's scroll restoration.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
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
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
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
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      `Page 1 of ${Math.max(1, Math.ceil(initialCatalog.length / 20))}`,
    ),
  );
  return {
    fetch,
    requests,
    i18n,
    removeRole: (id: string) => {
      catalog = catalog.filter((role) => role.id !== id);
    },
  };
}
function button(label: string) {
  const value = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === label,
  );
  if (!value) {
    throw new Error(`Expected ${label}`);
  }
  return value;
}
// The native input setter drives the field's change handler and owning query key.
async function search(value: string) {
  const input = document.querySelector<HTMLInputElement>("input[aria-label]");
  if (!input) {
    throw new Error("Expected search field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}
it("reaches distinct IDs on page7 and retains removable off-page and stale selections across search", async () => {
  const { requests, removeRole } = await mount(1);
  const last = CATALOG[120];
  if (!last) {
    throw new Error("Expected last catalog row");
  }
  for (let page = 2; page <= 7; page++) {
    await act(async () => button("Next").click());
    await vi.waitFor(() => expect(document.body.textContent).toContain(`Page ${page} of 7`));
  }
  expect(
    document
      .querySelector(`[role="checkbox"][aria-label="${last.name.en} (${last.key})"]`)
      ?.getAttribute("aria-checked"),
  ).toBe("true");
  expect(requests).toHaveLength(7);
  removeRole(last.id);
  // The field keeps typed spacing while the request carries the trimmed keyword from page 1.
  const field = await search("Role 2 ");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Page 1 of 1"));
  expect(field.value).toBe("Role 2 ");
  expect(requests.at(-1)).toMatchObject({ q: "Role 2", page: 1 });
  expect(document.querySelector('[role="checkbox"][aria-label="Role 121 (role-121)"]')).toBeNull();
  expect(document.querySelector('[aria-label="Remove Role 121 (role-121)"]')).not.toBeNull();
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Remove Role 121 (role-121)"]')?.click(),
  );
  expect(document.body.textContent).toContain("0 of 100 selected");
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe("[]");
});
it("blocks selection101, permits deselection, and accepts a later catalog identity after making room", async () => {
  await mount(100);
  await search("Role 101");
  await vi.waitFor(() =>
    expect(
      document.querySelector('[role="checkbox"][aria-label="Role 101 (role-101)"]'),
    ).not.toBeNull(),
  );
  const option = document.querySelector<HTMLElement>(
    '[role="checkbox"][aria-label="Role 101 (role-101)"]',
  );
  expect(option?.getAttribute("aria-disabled")).toBe("true");
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Remove Role 1 (role-1)"]')?.click(),
  );
  expect(option?.getAttribute("aria-disabled")).not.toBe("true");
  await act(async () => option?.click());
  const selected = JSON.parse(
    document.querySelector("output")?.getAttribute("data-selected") ?? "null",
  );
  expect(selected).toHaveLength(100);
  expect(
    setUserRolesInputSchema.safeParse({ userId: CATALOG[0]?.id, roleIds: selected }).success,
  ).toBe(true);
  expect(
    setUserRolesInputSchema.safeParse({
      userId: CATALOG[0]?.id,
      roleIds: [...selected, CATALOG[0]?.id],
    }).success,
  ).toBe(false);
});
it("preserves an oversized historical selection until the operator removes an entry", async () => {
  await mount(101);
  expect(document.body.textContent).toContain("101 of 100 selected");
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Remove Role 101 (role-101)"]')?.click(),
  );
  expect(document.body.textContent).toContain("100 of 100 selected");
  await act(async () => button("Clear selection").click());
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe("[]");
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
  const { requests, i18n } = await mount(0, catalog);
  await act(async () => {
    await i18n.loadLanguages("zh-CN");
    await i18n.changeLanguage("zh-CN");
  });
  expect(requests).toHaveLength(1);
  for (const role of catalog) {
    const option = document.querySelector<HTMLElement>(
      `[role="checkbox"][aria-label="${literal} (${role.key})"]`,
    );
    expect(option).not.toBeNull();
    await act(async () => option?.click());
  }
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe(
    JSON.stringify(catalog.map((role) => role.id)),
  );
  await search("no matching name");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(i18n.t("role:labels.noRoles")),
  );
  expect(
    document.querySelector(
      `[aria-label="${i18n.t("role:labels.removeSelection", { name: `${literal} (first-editor)` })}"]`,
    ),
  ).not.toBeNull();
  expect(
    document.querySelector(
      `[aria-label="${i18n.t("role:labels.removeSelection", { name: `${literal} (second-editor)` })}"]`,
    ),
  ).not.toBeNull();
  const reads = requests.length;
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  expect(requests).toHaveLength(reads);
  expect(
    document.querySelector('[aria-label="Remove Other English (second-editor)"]'),
  ).not.toBeNull();
  expect(document.querySelector("strong")).toBeNull();
  await act(async () =>
    document
      .querySelector<HTMLElement>('[aria-label="Remove Other English (second-editor)"]')
      ?.click(),
  );
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe(
    JSON.stringify([first.id]),
  );
});
