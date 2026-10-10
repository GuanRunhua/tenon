import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { setUserRolesInputSchema } from "@tenon/contracts/schemas";

import { RolePicker } from "./role-picker.tsx";
const CATALOG = Array.from({ length: 121 }, (_value, index) => ({
  id: `019a17e4-3c4b-7000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
  key: `role-${index + 1}`,
  nameEn: `Role ${index + 1}`,
  nameZh: null,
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
// A real 121-row catalog distinguishes navigation from an assignment-set size limit.
async function mount(initialCount: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const i18n = createI18n();
  await i18n.loadNamespaces("role");
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache = queryClient;
  let catalog = CATALOG.slice();
  const requests: unknown[] = [];
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, options) => {
    const input = JSON.parse(typeof options?.body === "string" ? options.body : "null").json;
    requests.push(input);
    const filtered = catalog.filter((role) => !input.q || role.nameEn.includes(input.q));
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
  const initial = initialCount === 1 ? CATALOG.slice(120) : CATALOG.slice(0, initialCount);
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
  await act(async () =>
    root?.render(
      <QueryClientProvider client={queryClient}>
        <I18nextProvider i18n={i18n}>
          <Probe />
        </I18nextProvider>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain("Page 1 of 7"));
  return {
    fetch,
    requests,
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
// The native input setter drives the mounted React draft and owning query key.
async function search(value: string) {
  const input = document.querySelector<HTMLInputElement>('[aria-label="Search roles…"]');
  if (!input) {
    throw new Error("Expected search field");
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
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
      .querySelector(`[role="checkbox"][aria-label="${last.nameEn}"]`)
      ?.getAttribute("aria-checked"),
  ).toBe("true");
  expect(requests).toHaveLength(7);
  removeRole(last.id);
  await search("Role 2");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Page 1 of 1"));
  expect(document.querySelector('[role="checkbox"][aria-label="Role 121"]')).toBeNull();
  expect(document.querySelector('[aria-label="Remove Role 121"]')).not.toBeNull();
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Remove Role 121"]')?.click(),
  );
  expect(document.body.textContent).toContain("0 of 100 selected");
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe("[]");
});
it("blocks selection101, permits deselection, and accepts a later catalog identity after making room", async () => {
  await mount(100);
  await search("Role 101");
  await vi.waitFor(() =>
    expect(document.querySelector('[role="checkbox"][aria-label="Role 101"]')).not.toBeNull(),
  );
  const option = document.querySelector<HTMLElement>('[role="checkbox"][aria-label="Role 101"]');
  expect(option?.getAttribute("aria-disabled")).toBe("true");
  await act(async () =>
    document.querySelector<HTMLElement>('[aria-label="Remove Role 1"]')?.click(),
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
    document.querySelector<HTMLElement>('[aria-label="Remove Role 101"]')?.click(),
  );
  expect(document.body.textContent).toContain("100 of 100 selected");
  await act(async () => button("Clear selection").click());
  expect(document.querySelector("output")?.getAttribute("data-selected")).toBe("[]");
});
