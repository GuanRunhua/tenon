// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  RouterProvider,
} from "@tanstack/react-router";
import { createColumnHelper } from "@tanstack/react-table";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { createI18n } from "#/lib/factories/i18n.factory.ts";
import { createQueryClient } from "#/lib/factories/query-client.factory.ts";
import { createSearchConfig, VALUE_TYPES } from "@tenon/contracts";

import { defineTableConfig } from "./factories/table-config.factory.ts";
import type { TableSearchController } from "./hooks/use-table-search.ts";
import { useTableSearch } from "./hooks/use-table-search.ts";
import { TenonTable } from "./tenon-table.tsx";
import type { TENON_TABLE_FEATURES } from "./tenon-table.tsx";

const DEFINITION = createSearchConfig({
  item: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    day: z.string(),
    createdAt: z.string(),
    amount: z.string(),
    currency: z.string(),
    quantity: z.number(),
    status: z.enum(["queued", "ready"]),
    phase: z.enum(["queued", "ready"]),
    presentation: z.string(),
    "contact.email": z.string(),
    verified: z.boolean(),
    confirmed: z.boolean(),
    lastSeenAt: z.string(),
  }),
  fields: {
    name: { valueType: VALUE_TYPES.TEXT, keyword: true, search: true, sort: true },
    status: { valueType: VALUE_TYPES.ENUM, search: true },
    phase: { valueType: VALUE_TYPES.ENUM, search: true },
    "contact.email": { valueType: VALUE_TYPES.TEXT, keyword: true, search: true },
    quantity: { valueType: VALUE_TYPES.NUMBER, sort: true },
    verified: { valueType: VALUE_TYPES.BOOLEAN, search: true },
  },
  defaultSort: "name",
});
type Page = z.output<typeof DEFINITION.offsetOutput>;
const PAGE: Page = {
  items: [
    {
      id: "one",
      name: "Sam",
      email: "sam@example.test",
      day: "2026-10-02",
      createdAt: "2026-10-02T13:40:54.766Z",
      amount: "12345678901234567890",
      currency: "AUD",
      quantity: 3,
      status: "ready",
      phase: "queued",
      presentation: "raw",
      "contact.email": "sam@example.nested",
      verified: true,
      confirmed: false,
      lastSeenAt: "2026-10-02T13:40:54.766Z",
    },
  ],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 1,
    pageCount: 1,
    hasPreviousPage: false,
    hasNextPage: false,
  },
};
const ENUM_OPTIONS = {
  queued: { label: "common:lists.loading" },
  ready: { label: "common:actions.done", tone: "positive" },
} satisfies EnumOptions<"queued" | "ready">;
const BOOLEAN_OPTIONS = {
  true: { label: "common:actions.done", tone: "positive" },
  false: { label: "common:actions.cancel", tone: "warning" },
} satisfies EnumOptions<"true" | "false">;
const HELPER = createColumnHelper<typeof TENON_TABLE_FEATURES, Page["items"][number]>();
const COLUMNS = HELPER.columns([
  HELPER.accessor("name", { header: "Name" }),
  HELPER.accessor("email", { header: "Email" }),
  HELPER.accessor("day", { header: "Day", meta: { valueType: "date" } }),
  HELPER.accessor("createdAt", {
    header: "Created",
    meta: { valueType: { type: "dateTime", timeZone: "UTC" } },
  }),
  HELPER.accessor("amount", {
    header: "Amount",
    meta: { valueType: { type: "money", currency: (row) => row.currency, unit: "minor" } },
  }),
  HELPER.accessor("quantity", {
    header: "Quantity",
    meta: { valueType: "number" },
    cell: () => <strong>Module value</strong>,
  }),
  HELPER.accessor("status", {
    header: "Status",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
  HELPER.accessor("presentation", {
    header: "Presentation only",
    meta: { valueType: "text", align: "end" },
  }),
  HELPER.accessor("phase", {
    header: "Phase",
    meta: { valueType: { type: "enum", options: ENUM_OPTIONS } },
  }),
  HELPER.accessor((row) => row["contact.email"], { id: "contact_email", header: "Path email" }),
  HELPER.accessor("verified", {
    header: "Verified",
    meta: { valueType: { type: "boolean", options: BOOLEAN_OPTIONS } },
  }),
  HELPER.accessor("confirmed", { header: "Confirmed", meta: { valueType: "boolean" } }),
  HELPER.accessor("lastSeenAt", {
    header: "Last seen",
    meta: { valueType: { type: "dateTime", timeZone: "UTC", relative: true } },
  }),
  HELPER.accessor("id", { header: "Reference", meta: { mono: true, copyable: true } }),
]);
// Every request reads the same page; the table, not the transport, is under test.
const BINDING = defineTableConfig(DEFINITION, {
  queryOptions: (input) => ({ queryKey: ["value-rows", input], queryFn: async () => PAGE }),
});
let root: Root | undefined;
let cache: ReturnType<typeof createQueryClient> | undefined;
beforeAll(async () => {
  await import("./components/advanced-filter/components/condition-builder/condition-builder.tsx");
});
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  cache?.clear();
  root = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Observe the real route/controller/query boundary; fixture state never enters production interfaces.
async function mountValues(memory = false) {
  const i18n = createI18n();
  const queryClient = createQueryClient({
    onAuthError: vi.fn<Parameters<typeof createQueryClient>[0]["onAuthError"]>(),
  });
  cache = queryClient;
  let controller: TableSearchController<typeof BINDING> | undefined;
  const committed = Promise.withResolvers<void>();
  function PageView() {
    const table = useTableSearch(BINDING, { syncToUrl: !memory });
    useEffect(() => {
      controller = table;
      committed.resolve();
    }, [table]);
    return (
      <TenonTable
        table={table}
        columns={COLUMNS}
        label="Value rows"
        filterLabels={{
          "contact.email": "Declared path email",
          status: { options: [{ value: "ready", label: "Wrong fallback" }] },
          phase: {
            label: "Wrong phase fallback",
            options: [{ value: "ready", label: "Wrong phase choice" }],
          },
        }}
      />
    );
  }
  const base = createRootRoute();
  const route = createRoute({
    getParentRoute: () => base,
    path: "values",
    validateSearch: BINDING.searchSchema,
    component: PageView,
  });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    history: createMemoryHistory({
      initialEntries: [`/values${defaultStringifySearch({ q: "sAm" })}`],
    }),
  });
  await router.load();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  );
  await committed.promise;
  await vi.waitFor(() => {
    act(() => {});
    expect(container.querySelector("tbody strong")?.textContent).toBe("Module value");
  });
  if (!controller) {
    throw new Error("Expected the mounted value controller");
  }
  if (memory) {
    await act(async () => {
      await controller?.setSearch({ q: "sAm" });
    });
  }
  await vi.waitFor(() => {
    act(() => {});
    expect(container.querySelector("tbody strong")?.textContent).toBe("Module value");
  });
  return { container, router };
}

it.each([false, true])(
  "uses default value cells while custom cells retain presentation and search mode memory=%s",
  async (memory) => {
    vi.setSystemTime(new Date("2026-10-02T16:10:00Z"));
    const { container } = await mountValues(memory);
    const cells = container.querySelectorAll("tbody td:not([data-spacer])");
    expect(cells).toHaveLength(14);
    expect(cells[2]?.querySelector("time")?.getAttribute("datetime")).toBe("2026-10-02");
    expect(cells[3]?.textContent).toBe("Oct 2, 2026, 01:40 PM");
    expect(cells[4]?.textContent).toBe("A$123,456,789,012,345,678.90");
    expect(cells[4]?.classList.contains("text-end")).toBe(true);
    expect(cells[5]?.textContent).toBe("Module value");
    expect(cells[5]?.classList.contains("text-end")).toBe(true);
    expect(cells[5]?.classList.contains("whitespace-nowrap")).toBe(true);
    expect(cells[6]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Done");
    expect(cells[7]?.classList.contains("text-end")).toBe(true);
    expect(cells[7]?.classList.contains("whitespace-nowrap")).toBe(false);
    expect(container.querySelector('th[aria-sort="none"]')?.classList.contains("text-end")).toBe(
      true,
    );
    expect(cells[0]?.querySelector("mark")?.textContent).toBe("Sam");
    expect(cells[1]?.querySelector("mark")).toBeNull();
    expect(cells[9]?.querySelector("mark")?.textContent).toBe("sam");
    expect(cells[5]?.getAttribute("style")).toContain("--col-5-size");
    expect(cells[10]?.querySelector('[data-slot="badge"]')?.textContent).toBe("Done");
    expect(
      cells[10]?.querySelector('[data-slot="badge"]')?.classList.contains("text-success"),
    ).toBe(true);
    expect(cells[11]?.textContent).toBe("No");
    expect(cells[11]?.querySelector('[data-slot="badge"]')).toBeNull();
    const lastSeen = cells[12]?.querySelector("time");
    expect(lastSeen?.textContent).toBe("2 hours ago");
    expect(lastSeen?.getAttribute("datetime")).toBe("2026-10-02T13:40:54.766Z");
    expect(lastSeen?.getAttribute("title")).toBe("Oct 2, 2026, 01:40:54 PM");
    expect(cells[13]?.querySelector(".font-mono")?.textContent).toBe("one");
    expect(cells[13]?.querySelector("button")?.getAttribute("aria-label")).toBe("Copy Reference");
  },
);

it("keeps enum cells and declared quick/advanced choices on the same map without adding fields", async () => {
  const { container } = await mountValues();
  const status = container.querySelector('button[aria-label="Filter Status"]');
  if (!(status instanceof HTMLButtonElement)) {
    throw new Error("Expected the status filter");
  }
  await act(async () => status.click());
  const quickLabels = Array.from(
    document.querySelectorAll('[role="menuitemcheckbox"]'),
    (node) => node.textContent,
  );
  expect(quickLabels).toContain("Done");
  expect(quickLabels).not.toContain("Wrong fallback");
  await act(async () =>
    status.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  const advanced = container.querySelector('button[aria-label="Filters"]');
  if (!(advanced instanceof HTMLButtonElement)) {
    throw new Error("Expected advanced filters");
  }
  await act(async () => advanced.click());
  const builderTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (tab) => tab.textContent === "Condition builder",
  );
  if (!builderTab) {
    throw new Error("Expected condition builder tab");
  }
  await act(async () => builderTab.click());
  await vi.waitFor(() => {
    act(() => {});
    expect(container.querySelector('button[title="Add rule"]')).not.toBeNull();
  });
  const addRule = Array.from(container.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === "Add rule",
  );
  if (!addRule) {
    throw new Error("Expected Add rule");
  }
  await act(async () => addRule.click());
  const field = container.querySelector('button[aria-label="Field"]');
  if (!(field instanceof HTMLButtonElement)) {
    throw new Error("Expected the field selector");
  }
  await act(async () => field.click());
  const fieldLabels = Array.from(
    document.querySelectorAll('[role="option"]'),
    (node) => node.textContent,
  );
  expect(fieldLabels).toStrictEqual(["Name", "Status", "Phase", "Declared path email", "Verified"]);
  const phase = Array.from(document.querySelectorAll('[role="option"]')).find(
    (node) => node.textContent === "Phase",
  );
  if (!(phase instanceof HTMLElement)) {
    throw new Error("Expected declared Phase");
  }
  await act(async () => phase.click());
  const value = container.querySelector('button[aria-label="Value"]');
  if (!(value instanceof HTMLButtonElement)) {
    throw new Error("Expected the enum value selector");
  }
  await act(async () => value.click());
  const valuePopup = document.getElementById(value.getAttribute("aria-controls") ?? "");
  expect(
    Array.from(valuePopup?.querySelectorAll('[role="option"]') ?? [], (node) => node.textContent),
  ).toStrictEqual(["Loading…", "Done"]);
});

it("labels boolean filter choices with the column's true/false options", async () => {
  const { container } = await mountValues();
  const verified = container.querySelector('button[aria-label="Filter Verified"]');
  if (!(verified instanceof HTMLButtonElement)) {
    throw new Error("Expected the verified filter");
  }
  await act(async () => verified.click());
  const select = document.querySelector('button[aria-label="Verified"]');
  if (!(select instanceof HTMLButtonElement)) {
    throw new Error("Expected the verified choice selector");
  }
  await act(async () => select.click());
  const popup = document.getElementById(select.getAttribute("aria-controls") ?? "");
  expect(
    Array.from(popup?.querySelectorAll('[role="option"]') ?? [], (node) => node.textContent),
  ).toStrictEqual(["Verified: All", "Done", "Cancel"]);
});
